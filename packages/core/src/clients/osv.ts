// Cliente do OSV: consulta por pacote, ou por pacote e versão (o OSV casa a faixa),
// uma a uma ou em lote.

import { type HttpOptions, MalformedResponseError, requestJson } from "../http.ts";
import type { Vulnerability } from "../metadata.ts";
import type { Ecosystem } from "../types.ts";

const QUERY = "https://api.osv.dev/v1/query";
const HOUR = 3_600_000;
const OSV_ECOSYSTEM: Record<Ecosystem, string> = { npm: "npm", pypi: "PyPI" };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

export function parseOsv(body: unknown): Vulnerability[] {
  if (!isObj(body)) throw new MalformedResponseError("resposta do OSV não é um objeto");
  if (body.vulns === undefined) return [];
  if (!Array.isArray(body.vulns)) throw new MalformedResponseError("OSV: vulns inválido");
  return body.vulns.filter(isObj).map((vuln) => {
    if (typeof vuln.id !== "string") throw new MalformedResponseError("OSV: vuln sem id");
    const specific = isObj(vuln.database_specific) ? vuln.database_specific : {};
    return {
      id: vuln.id,
      aliases: strings(vuln.aliases),
      cwes: strings(specific.cwe_ids),
      withdrawn: typeof vuln.withdrawn === "string" && vuln.withdrawn !== "",
    };
  });
}

export class OsvClient {
  private readonly http: HttpOptions;

  constructor(http: HttpOptions) {
    this.http = http;
  }

  async query(ecosystem: Ecosystem, name: string, version?: string): Promise<Vulnerability[]> {
    const body: Record<string, unknown> = {
      package: { name, ecosystem: OSV_ECOSYSTEM[ecosystem] },
    };
    if (version !== undefined) body.version = version;
    const response = await requestJson(this.http, {
      url: QUERY,
      method: "POST",
      body,
      ttlMs: HOUR,
    });
    if (response.status === 404) return [];
    return parseOsv(response.body);
  }

  /**
   * Várias consultas em lote (`/v1/querybatch`, até 1.000 por requisição). O lote só
   * devolve ids; o detalhe de cada id que não é `MAL-` vem de `/v1/vulns/{id}`, porque
   * malware também aparece como GHSA com alias `MAL-` ou `CWE-506`.
   */
  async queryBatch(queries: OsvQuery[]): Promise<Vulnerability[][]> {
    const ids: string[][] = [];
    for (let start = 0; start < queries.length; start += BATCH_SIZE) {
      const chunk = queries.slice(start, start + BATCH_SIZE);
      const response = await requestJson(this.http, {
        url: QUERY_BATCH,
        method: "POST",
        body: {
          queries: chunk.map((q) => {
            const query: Obj = { package: { name: q.name, ecosystem: OSV_ECOSYSTEM[q.ecosystem] } };
            if (q.version !== undefined) query.version = q.version;
            return query;
          }),
        },
        ttlMs: HOUR,
      });
      const results = isObj(response.body) ? response.body.results : undefined;
      if (!Array.isArray(results) || results.length !== chunk.length) {
        throw new MalformedResponseError("OSV: resultado do lote inválido");
      }
      for (const [index, result] of results.entries()) {
        if (isObj(result) && typeof result.next_page_token === "string") {
          // Mais de uma página: a consulta individual traz tudo.
          const q = chunk[index] as OsvQuery;
          ids.push((await this.query(q.ecosystem, q.name, q.version)).map((v) => v.id));
          continue;
        }
        const vulns = isObj(result) && Array.isArray(result.vulns) ? result.vulns : [];
        ids.push(vulns.filter(isObj).flatMap((v) => (typeof v.id === "string" ? [v.id] : [])));
      }
    }
    const unique = [...new Set(ids.flat())];
    const details = new Map<string, Vulnerability>();
    await mapLimit(unique, DETAIL_CONCURRENCY, async (id) => {
      details.set(id, await this.vulnerability(id));
    });
    return ids.map((list) => list.map((id) => details.get(id) as Vulnerability));
  }

  private async vulnerability(id: string): Promise<Vulnerability> {
    const bare: Vulnerability = { id, aliases: [], cwes: [], withdrawn: false };
    if (id.startsWith("MAL-")) return bare;
    const response = await requestJson(this.http, {
      url: `${VULN}/${encodeURIComponent(id)}`,
      ttlMs: DAY,
    });
    if (response.status === 404) return bare;
    const [parsed] = parseOsv({ vulns: [response.body] });
    if (!parsed) throw new MalformedResponseError(`OSV: registro ${id} inválido`);
    return parsed;
  }
}

export interface OsvQuery {
  ecosystem: Ecosystem;
  name: string;
  version?: string;
}

const QUERY_BATCH = "https://api.osv.dev/v1/querybatch";
const VULN = "https://api.osv.dev/v1/vulns";
const BATCH_SIZE = 1000;
const DETAIL_CONCURRENCY = 8;
const DAY = 24 * HOUR;

/** Executa `fn` em cada item com no máximo `limit` em paralelo. */
export async function mapLimit<T>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      await fn(items[index] as T, index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
