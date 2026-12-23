// Cliente do OSV: consulta por pacote, ou por pacote e versão (o OSV casa a faixa).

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
}
