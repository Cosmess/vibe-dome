// fetch falso para os testes: só responde o que está no mapa e anota o que faltou.
//
// O lote do OSV (`/v1/querybatch`) é respondido decompondo cada consulta nas mesmas
// respostas individuais (`/v1/query`), e `/v1/vulns/{id}` pelos registros que elas
// trazem. Assim uma resposta gravada serve às duas formas de consulta.

import type { FetchLike } from "../../packages/core/src/http.ts";

export interface Reply {
  status: number;
  body?: unknown;
  /** Corpo cru, para respostas que não são JSON. */
  raw?: string;
}

export const OSV_QUERY = "https://api.osv.dev/v1/query";
const OSV_BATCH = "https://api.osv.dev/v1/querybatch";
const OSV_VULN = "https://api.osv.dev/v1/vulns/";

export const replyKey = (method: string, url: string, body?: unknown): string =>
  `${method} ${url} ${body === undefined ? "" : JSON.stringify(body)}`;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Normaliza a consulta do OSV para a mesma ordem de campos do cliente. */
function osvBody(query: Obj): Obj {
  const pkg = isObj(query.package) ? query.package : {};
  const body: Obj = { package: { name: pkg.name, ecosystem: pkg.ecosystem } };
  if (query.version !== undefined) body.version = query.version;
  return body;
}

export function fakeFetch(replies: Map<string, Reply>, misses: string[] = []): FetchLike {
  const vulns = new Map<string, unknown>();
  for (const [key, reply] of replies) {
    if (!key.startsWith(`POST ${OSV_QUERY} `) || !isObj(reply.body)) continue;
    const list = reply.body.vulns;
    if (Array.isArray(list)) for (const v of list) if (isObj(v)) vulns.set(String(v.id), v);
  }
  const respond = (reply: Reply) =>
    new Response(reply.raw ?? JSON.stringify(reply.body ?? null), { status: reply.status });

  return async (url, init) => {
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;

    if (url === OSV_BATCH && isObj(body) && Array.isArray(body.queries)) {
      const results: unknown[] = [];
      for (const query of body.queries) {
        const key = replyKey("POST", OSV_QUERY, osvBody(query as Obj));
        const reply = replies.get(key);
        if (!reply) {
          misses.push(key);
          throw new Error("sem resposta gravada");
        }
        if (reply.status !== 200) return respond(reply);
        const list = isObj(reply.body) && Array.isArray(reply.body.vulns) ? reply.body.vulns : [];
        results.push({ vulns: list.filter(isObj).map((v) => ({ id: v.id })) });
      }
      return respond({ status: 200, body: { results } });
    }
    if (url.startsWith(OSV_VULN)) {
      const record = vulns.get(decodeURIComponent(url.slice(OSV_VULN.length)));
      return respond(record ? { status: 200, body: record } : { status: 404 });
    }

    const key = replyKey(method, url, body);
    const reply = replies.get(key);
    if (!reply) {
      misses.push(key);
      throw new Error("sem resposta gravada");
    }
    return respond(reply);
  };
}
