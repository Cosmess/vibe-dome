// Detalhes do motor. Os casos do benchmark rodam pelo `check` em benchmark/test/run.test.ts.

import { describe, expect, it } from "vitest";
import { fakeFetch } from "../../../benchmark/src/fake-fetch.ts";
import {
  daysAgo,
  manyVersions,
  NO_VULNS,
  NOW,
  npmReplies,
  packument,
  SCENARIOS,
  syntheticBase,
} from "../../../benchmark/src/scenarios.ts";
import { Engine } from "../src/engine.ts";
import { DEFAULT_LIMITS } from "../src/limits.ts";

const base = syntheticBase();

describe("motor", () => {
  it("prazo estourado vira UNVERIFIABLE", async () => {
    const engine = new Engine({
      fetch: () => new Promise(() => {}),
      base,
      now: () => NOW,
      limits: { ...DEFAULT_LIMITS, decisionTimeoutMs: 20, requestTimeoutMs: 1000 },
    });
    const verdict = await engine.evaluate({ ecosystem: "npm", name: "lento", source: "registry" });
    expect(verdict.decision).toBe("deny");
    expect(verdict.findings[0]).toMatchObject({
      code: "UNVERIFIABLE",
      evidence: { reason: "timeout" },
    });
  });

  it("faixa que o leitor não entende vira UNVERIFIABLE", async () => {
    const replies = new Map(SCENARIOS["synthetic-osv-down"]?.replies);
    const engine = new Engine({ fetch: fakeFetch(replies), base, now: () => NOW });
    const verdict = await engine.evaluate({
      ecosystem: "npm",
      name: "vd-synthetic-ordinary",
      range: "workspace:^1",
      source: "registry",
    });
    expect(verdict.findings[0]).toMatchObject({
      code: "UNVERIFIABLE",
      evidence: { reason: "range" },
    });
  });

  it("rede fora cai no modo offline", async () => {
    const replies = new Map(SCENARIOS["synthetic-osv-down"]?.replies);
    const engine = new Engine({ fetch: fakeFetch(replies), base, now: () => NOW });
    const verdict = await engine.evaluate({
      ecosystem: "npm",
      name: "vd-synthetic-ordinary",
      source: "registry",
    });
    expect(verdict).toMatchObject({ decision: "deny", offline: true });
  });

  it("popular sem rede passa, marcado como offline", async () => {
    const engine = new Engine({ fetch: fakeFetch(new Map()), base, now: () => NOW, offline: true });
    const verdict = await engine.evaluate({ ecosystem: "npm", name: "axios", source: "registry" });
    expect(verdict).toEqual({ decision: "allow", findings: [], offline: true });
  });

  it("versão recente que corrige falha conhecida passa", async () => {
    const replies = new Map(
      npmReplies(
        "vd-synthetic-popular",
        {
          status: 200,
          body: packument(
            "vd-synthetic-popular",
            { ...manyVersions(5, 900), "4.1.3": daysAgo(40), "4.2.0": daysAgo(1) },
            daysAgo(900),
          ),
        },
        2_000_000,
        {
          "4.2.0": NO_VULNS,
          "4.1.3": { status: 200, body: { vulns: [{ id: "GHSA-xxxx-yyyy-zzzz" }] } },
        },
      ),
    );
    const engine = new Engine({ fetch: fakeFetch(replies), base, now: () => NOW });
    const verdict = await engine.evaluate({
      ecosystem: "npm",
      name: "vd-synthetic-popular",
      range: "4.2.0",
      source: "registry",
    });
    expect(verdict.decision).toBe("allow");
  });

  it("o caminho na árvore vai para cada Finding", async () => {
    const engine = new Engine({ fetch: fakeFetch(new Map()), base, now: () => NOW, offline: true });
    const verdict = await engine.evaluate(
      { ecosystem: "npm", name: "axxios", source: "registry" },
      { path: ["app", "lib", "axxios"] },
    );
    expect(verdict.findings.map((f) => f.path)).toEqual([["app", "lib", "axxios"]]);
  });

  it("usa o OSV buscado em lote sem nova consulta", async () => {
    const replies = new Map(SCENARIOS["synthetic-npm-malicious-third-level"]?.replies);
    const misses: string[] = [];
    let osvCalls = 0;
    const inner = fakeFetch(replies, misses);
    const engine = new Engine({
      fetch: async (url, init) => {
        if (url.includes("api.osv.dev")) osvCalls++;
        return inner(url, init);
      },
      base,
      now: () => NOW,
    });
    await engine.prefetchOsv([{ ecosystem: "npm", name: "vd-synthetic-evil", version: "1.5.0" }]);
    const before = osvCalls;
    const verdict = await engine.evaluate({
      ecosystem: "npm",
      name: "vd-synthetic-evil",
      range: "1.5.0",
      source: "registry",
    });
    expect(osvCalls).toBe(before);
    expect(misses).toEqual([]);
    expect(verdict.findings.map((f) => f.code)).toContain("KNOWN_MALWARE");
  });
});
