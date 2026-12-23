// Roda um caso de pacote pelo `check` do core, com rede (respostas gravadas ou
// sintéticas) ou sem rede, e compara com o resultado esperado. Nunca acessa a rede.
//
// Casos reais avaliam o pacote pedido com dados reais; a árvore deles não é resolvida
// aqui. A árvore é coberta pelos casos sintéticos e pelos testes dos leitores do core,
// que usam saídas reais de npm, pip e uv (benchmark/trees).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultLocalBase, type LocalBase } from "../../packages/core/src/base/local-base.ts";
import { type CheckResult, check } from "../../packages/core/src/check.ts";
import { Engine } from "../../packages/core/src/engine.ts";
import { MemoryCache } from "../../packages/core/src/http.ts";
import type { PackageRequest } from "../../packages/core/src/types.ts";
import { fakeFetch, type Reply, replyKey } from "./fake-fetch.ts";
import { NOW, SCENARIOS, syntheticBase } from "./scenarios.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export interface ExpectedResult {
  decision: "allow" | "deny";
  codes?: string[];
  suggestion?: { name: string; version?: string };
}

export interface PackageCase {
  id: string;
  kind: "package";
  origin: "real" | "synthetic";
  request: PackageRequest;
  expected: { online: ExpectedResult; offline: ExpectedResult };
  fixtures?: string[];
}

export type Mode = "online" | "offline";

export interface CaseRun {
  verdict: CheckResult;
  /** Diferenças em relação ao esperado; vazio quando o caso passa. */
  problems: string[];
  ms: number;
}

function recorded(paths: string[]): [string, Reply][] {
  return paths.map((path) => {
    const fixture = JSON.parse(readFileSync(join(ROOT, "fixtures", path), "utf8"));
    return [
      replyKey(fixture.method, fixture.url, fixture.requestBody),
      { status: fixture.status, body: fixture.body },
    ];
  });
}

let realBase: LocalBase | undefined;

export async function runPackageCase(c: PackageCase, mode: Mode): Promise<CaseRun> {
  const scenario = SCENARIOS[c.id];
  const replies = new Map(
    c.origin === "real" ? recorded(c.fixtures ?? []) : (scenario?.replies ?? []),
  );
  if (c.origin === "real" && !realBase) realBase = defaultLocalBase();
  const base = c.origin === "real" && realBase ? realBase : syntheticBase();
  const misses: string[] = [];
  const engine = new Engine({
    fetch: fakeFetch(mode === "online" ? replies : new Map(), misses),
    cache: new MemoryCache(),
    base,
    now: () => NOW,
    offline: mode === "offline",
  });
  const tree = scenario?.tree;
  const started = performance.now();
  const verdict = await check(engine, {
    packages: [c.request],
    ...(tree ? { resolver: async () => tree } : {}),
  });
  const ms = performance.now() - started;
  return { verdict, problems: compare(verdict, c.expected[mode], misses), ms };
}

export function compare(
  verdict: CheckResult,
  expected: ExpectedResult,
  misses: string[],
): string[] {
  const problems: string[] = [];
  for (const miss of misses) problems.push(`sem resposta gravada: ${miss}`);
  if (verdict.decision !== expected.decision) {
    problems.push(`decisão ${verdict.decision}, esperado ${expected.decision}`);
  }
  const codes = verdict.findings.map((f) => f.code);
  for (const code of expected.codes ?? []) {
    if (!codes.includes(code as (typeof codes)[number])) {
      problems.push(`falta ${code} (veio ${codes.join(", ") || "nada"})`);
    }
  }
  if (expected.decision === "allow" && verdict.findings.length > 0) {
    problems.push(`allow com achados: ${codes.join(", ")}`);
  }
  if (expected.suggestion) {
    const s = verdict.suggestion;
    if (s?.name !== expected.suggestion.name) {
      problems.push(`sugestão ${s?.name ?? "nenhuma"}, esperado ${expected.suggestion.name}`);
    } else if (expected.suggestion.version && s.version !== expected.suggestion.version) {
      problems.push(
        `versão sugerida ${s.version ?? "nenhuma"}, esperado ${expected.suggestion.version}`,
      );
    }
  }
  return problems;
}
