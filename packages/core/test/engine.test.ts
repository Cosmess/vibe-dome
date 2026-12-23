// Motor contra os casos do benchmark: os reais com as respostas gravadas, os sintéticos
// com respostas montadas aqui a partir do `scenario` de cada caso. Sem rede.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { defaultLocalBase, type LocalBase } from "../src/base/local-base.ts";
import { Engine } from "../src/engine.ts";
import type { FetchLike } from "../src/http.ts";
import { DEFAULT_LIMITS } from "../src/limits.ts";
import type { PackageRequest, Verdict } from "../src/types.ts";
import { testBase } from "./helpers.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "benchmark");
/** Pouco depois da gravação das fixtures; as idades dos casos reais contam daqui. */
const NOW = new Date("2026-12-23T23:30:00Z");
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

interface Expected {
  decision: "allow" | "deny";
  codes?: string[];
  suggestion?: { name: string; version?: string };
}

interface Case {
  id: string;
  kind: "package" | "command";
  origin: "real" | "synthetic";
  request: PackageRequest;
  expected: { online: Expected; offline: Expected };
  fixtures?: string[];
}

interface Reply {
  status: number;
  body?: unknown;
  /** Corpo cru, para respostas que não são JSON. */
  raw?: string;
}

const key = (method: string, url: string, body?: unknown) =>
  `${method} ${url} ${body === undefined ? "" : JSON.stringify(body)}`;

/** fetch falso: só responde o que está no mapa e anota o que faltou. */
function fakeFetch(replies: Map<string, Reply>, misses: string[]): FetchLike {
  return async (url, init) => {
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    const reply = replies.get(key(init.method ?? "GET", url, body));
    if (!reply) {
      misses.push(key(init.method ?? "GET", url, body));
      throw new Error("sem resposta gravada");
    }
    const text = reply.raw ?? JSON.stringify(reply.body ?? null);
    return new Response(text, { status: reply.status });
  };
}

function loadCases(): Case[] {
  const dir = join(ROOT, "cases");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Case)
    .filter((c) => c.kind === "package");
}

function recorded(paths: string[]): Map<string, Reply> {
  const replies = new Map<string, Reply>();
  for (const path of paths) {
    const fixture = JSON.parse(readFileSync(join(ROOT, "fixtures", path), "utf8"));
    replies.set(key(fixture.method, fixture.url, fixture.requestBody), {
      status: fixture.status,
      body: fixture.body,
    });
  }
  return replies;
}

// --- Respostas sintéticas -----------------------------------------------------------

const REGISTRY = "https://registry.npmjs.org";
const DOWNLOADS = "https://api.npmjs.org/downloads/point/last-week";
const OSV = "https://api.osv.dev/v1/query";

function packument(name: string, versions: Record<string, string>, created?: string): unknown {
  const times = Object.values(versions).sort();
  return {
    name,
    "dist-tags": { latest: Object.keys(versions).at(-1) },
    time: { created: created ?? times[0], modified: times.at(-1), ...versions },
    versions: Object.fromEntries(Object.keys(versions).map((v) => [v, { version: v }])),
  };
}

function npmReplies(
  name: string,
  doc: Reply,
  downloads: number,
  osv: Record<string, Reply>,
): [string, Reply][] {
  const out: [string, Reply][] = [
    [key("GET", `${REGISTRY}/${name.replace("/", "%2F")}`), doc],
    [key("GET", `${DOWNLOADS}/${name}`), { status: 200, body: { downloads } }],
  ];
  for (const [version, reply] of Object.entries(osv)) {
    const body: Record<string, unknown> = { package: { name, ecosystem: "npm" } };
    if (version !== "*") body.version = version;
    out.push([key("POST", OSV, body), reply]);
  }
  return out;
}

const NO_VULNS: Reply = { status: 200, body: {} };
const manyVersions = (count: number, firstDaysAgo: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`1.${i}.0`, daysAgo(firstDaysAgo - i * 30)]),
  );

const SYNTHETIC: Record<string, [string, Reply][]> = {
  "synthetic-malformed-response": [
    [key("GET", `${REGISTRY}/vd-synthetic-malformed`), { status: 200, raw: "<html>oops" }],
    [key("GET", `${DOWNLOADS}/vd-synthetic-malformed`), { status: 200, body: { downloads: 5 } }],
  ],
  "synthetic-npm-fake-scope": npmReplies(
    "@axios/axios",
    { status: 200, body: packument("@axios/axios", { "1.0.0": daysAgo(10) }) },
    3,
    { "1.0.0": NO_VULNS, "*": NO_VULNS },
  ),
  "synthetic-npm-fresh-version-explicit": npmReplies(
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
    { "4.2.0": NO_VULNS, "4.1.3": NO_VULNS },
  ),
  "synthetic-npm-new-package": npmReplies(
    "vd-synthetic-brand-new",
    { status: 200, body: packument("vd-synthetic-brand-new", { "0.1.0": daysAgo(5) }) },
    12,
    { "0.1.0": NO_VULNS, "*": NO_VULNS },
  ),
  "synthetic-npm-not-found": npmReplies("vd-synthetic-nonexistent-helper", { status: 404 }, 0, {
    "*": NO_VULNS,
  }),
  "synthetic-npm-types-typo": npmReplies("@types/nod", { status: 404 }, 0, { "*": NO_VULNS }),
  "synthetic-osv-down": npmReplies(
    "vd-synthetic-ordinary",
    { status: 200, body: packument("vd-synthetic-ordinary", manyVersions(8, 800)) },
    40_000,
    { "1.7.0": { status: 503 }, "*": { status: 503 } },
  ),
  "synthetic-pypi-sdist-only": [
    [
      key("GET", "https://pypi.org/simple/vd-synthetic-sdist-only/"),
      {
        status: 200,
        body: {
          files: [
            {
              filename: "vd_synthetic_sdist_only-0.3.0.tar.gz",
              "upload-time": daysAgo(400),
              yanked: false,
            },
          ],
        },
      },
    ],
    [
      key("GET", "https://pypi.org/pypi/vd-synthetic-sdist-only/json"),
      { status: 200, body: { info: { summary: "x" } } },
    ],
    [
      key("POST", OSV, {
        package: { name: "vd-synthetic-sdist-only", ecosystem: "PyPI" },
        version: "0.3.0",
      }),
      NO_VULNS,
    ],
    [
      key("POST", OSV, { package: { name: "vd-synthetic-sdist-only", ecosystem: "PyPI" } }),
      NO_VULNS,
    ],
  ],
};

/** Casos que dependem da resolução da árvore inteira (próxima PR da etapa 1). */
const NEEDS_TREE = new Set([
  "synthetic-npm-fresh-transitive-cutoff",
  "synthetic-npm-malicious-third-level",
]);

/** Base dos sintéticos: os populares que os cenários citam. */
const SYNTHETIC_BASE = testBase({
  npm: [
    ["axios", 151_491_174],
    ["@types/node", null],
    ["vd-synthetic-popular", 2_000_000],
  ],
});

function check(verdict: Verdict, expected: Expected): void {
  expect(verdict.decision).toBe(expected.decision);
  const codes = verdict.findings.map((f) => f.code);
  for (const code of expected.codes ?? []) expect(codes).toContain(code);
  if (expected.decision === "allow") expect(verdict.findings).toEqual([]);
  if (expected.suggestion) expect(verdict.suggestion).toMatchObject(expected.suggestion);
}

describe("motor contra os casos do benchmark", () => {
  const cases = loadCases();
  const realBase = defaultLocalBase();

  for (const c of cases) {
    if (NEEDS_TREE.has(c.id)) {
      it.todo(`${c.id} (resolução da árvore)`);
      continue;
    }
    const base: LocalBase = c.origin === "real" ? realBase : SYNTHETIC_BASE;
    const replies =
      c.origin === "real" ? recorded(c.fixtures ?? []) : new Map(SYNTHETIC[c.id] ?? []);

    it(`${c.id} com rede`, async () => {
      const misses: string[] = [];
      const engine = new Engine({ fetch: fakeFetch(replies, misses), base, now: () => NOW });
      const verdict = await engine.evaluate(c.request);
      // NetworkError vira modo offline; aqui isso só pode ser o 503 do cenário.
      if (c.id !== "synthetic-osv-down") expect(misses).toEqual([]);
      expect(verdict.offline).toBe(c.id === "synthetic-osv-down");
      check(verdict, c.expected.online);
    });

    it(`${c.id} sem rede`, async () => {
      const misses: string[] = [];
      const engine = new Engine({
        fetch: fakeFetch(new Map(), misses),
        base,
        now: () => NOW,
        offline: true,
      });
      const verdict = await engine.evaluate(c.request);
      expect(misses).toEqual([]);
      check(verdict, c.expected.offline);
    });
  }
});

describe("motor: detalhes", () => {
  const base = SYNTHETIC_BASE;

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
    const replies = new Map(SYNTHETIC["synthetic-osv-down"]);
    const engine = new Engine({ fetch: fakeFetch(replies, []), base, now: () => NOW });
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

  it("popular sem rede passa, marcado como offline", async () => {
    const engine = new Engine({
      fetch: fakeFetch(new Map(), []),
      base,
      now: () => NOW,
      offline: true,
    });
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
    const engine = new Engine({ fetch: fakeFetch(replies, []), base, now: () => NOW });
    const verdict = await engine.evaluate({
      ecosystem: "npm",
      name: "vd-synthetic-popular",
      range: "4.2.0",
      source: "registry",
    });
    expect(verdict.decision).toBe("allow");
  });

  it("o caminho na árvore vai para cada Finding", async () => {
    const engine = new Engine({
      fetch: fakeFetch(new Map(), []),
      base,
      now: () => NOW,
      offline: true,
    });
    const verdict = await engine.evaluate(
      { ecosystem: "npm", name: "axxios", source: "registry" },
      { path: ["app", "lib", "axxios"] },
    );
    expect(verdict.findings.map((f) => f.path)).toEqual([["app", "lib", "axxios"]]);
  });
});
