import { describe, expect, it } from "vitest";
import { fakeFetch, OSV_QUERY, type Reply, replyKey } from "../../../benchmark/src/fake-fetch.ts";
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
import { check, checkTree, combine, exactRange } from "../src/check.ts";
import { OsvClient } from "../src/clients/osv.ts";
import { Engine } from "../src/engine.ts";
import { MemoryCache } from "../src/http.ts";
import { isMalware } from "../src/metadata.ts";
import { ResolutionError } from "../src/process.ts";
import { scan } from "../src/scan.ts";
import type { ResolvedTree } from "../src/tree/npm.ts";
import type { TreeNode } from "../src/tree/types.ts";
import { testBase } from "./helpers.ts";

const scenario = SCENARIOS["synthetic-npm-malicious-third-level"];
const replies = new Map(scenario?.replies);
const TOP = { ecosystem: "npm" as const, name: "vd-synthetic-top", source: "registry" as const };

function engine(map: Map<string, Reply> = replies, offline = false) {
  return new Engine({
    fetch: fakeFetch(map),
    cache: new MemoryCache(),
    base: syntheticBase(),
    now: () => NOW,
    offline,
  });
}

const node = (name: string, path: string[], extra: Partial<TreeNode> = {}): TreeNode => ({
  ecosystem: "npm",
  name,
  version: "1.5.0",
  source: "registry",
  path,
  hasInstallScript: false,
  ...extra,
});

describe("check", () => {
  it("só os nós novos da árvore são avaliados", async () => {
    const tree = scenario?.tree as ResolvedTree;
    const previous = new Set(["vd-synthetic-evil@1.5.0"]);
    const result = await check(engine(), {
      packages: [TOP],
      resolver: async () => ({ nodes: tree.nodes, previous }),
    });
    // evil já estava no lockfile: o incremental não o reavalia.
    expect(result.decision).toBe("allow");
    expect(result.checked).toBe(1 + 2);
  });

  it("falha na resolução vira UNVERIFIABLE", async () => {
    const result = await check(engine(), {
      packages: [TOP],
      resolver: async () => {
        throw new ResolutionError("npm: ETARGET");
      },
    });
    expect(result.decision).toBe("deny");
    expect(result.findings[0]).toMatchObject({
      code: "UNVERIFIABLE",
      evidence: { reason: "resolution", detail: "npm: ETARGET" },
    });
  });

  it("dependência indireta de git vira UNTRUSTED_SOURCE", async () => {
    const result = await check(engine(), {
      packages: [TOP],
      resolver: async () => ({
        nodes: [
          node("vd-synthetic-top", ["vd-synthetic-top"]),
          node("lib", ["vd-synthetic-top", "lib"], { source: "git" }),
        ],
        previous: new Set(),
      }),
    });
    expect(result.findings).toEqual([
      expect.objectContaining({
        code: "UNTRUSTED_SOURCE",
        package: "lib",
        path: ["vd-synthetic-top", "lib"],
      }),
    ]);
  });

  it("pacote pedido negado: a árvore nem é resolvida", async () => {
    let resolved = false;
    const result = await check(engine(), {
      packages: [{ ecosystem: "npm", name: "vd-synthetic-evil", source: "registry" }],
      resolver: async () => {
        resolved = true;
        return { nodes: [], previous: new Set() };
      },
    });
    expect(result.decision).toBe("deny");
    expect(resolved).toBe(false);
  });

  it("sem rede, só os pacotes pedidos (ADR-0012)", async () => {
    let resolved = false;
    const result = await check(engine(new Map(), true), {
      packages: [{ ecosystem: "npm", name: "axios", source: "registry" }],
      resolver: async () => {
        resolved = true;
        return { nodes: [], previous: new Set() };
      },
    });
    expect(result).toMatchObject({ decision: "allow", offline: true, checked: 1 });
    expect(resolved).toBe(false);
  });

  it("plano de scripts: allowlist roda, o resto fica desligado", async () => {
    const extra = new Map([
      ...replies,
      ...(SCENARIOS["synthetic-npm-fresh-transitive-cutoff"]?.replies ?? []),
    ]);
    const result = await check(engine(extra), {
      packages: [TOP],
      scriptsAllowlist: new Set(["vd-synthetic-mid"]),
      resolver: async () => ({
        nodes: [
          node("vd-synthetic-top", ["vd-synthetic-top"], { hasInstallScript: true }),
          node("vd-synthetic-mid", ["vd-synthetic-top", "vd-synthetic-mid"], {
            hasInstallScript: true,
          }),
        ],
        previous: new Set(),
      }),
    });
    expect(result.scripts).toEqual({
      run: ["vd-synthetic-mid@1.5.0"],
      skipped: ["vd-synthetic-top@1.5.0"],
    });
  });

  it("nó PyPI da árvore é avaliado pela versão exata (==)", async () => {
    const pypi = new Map<string, Reply>([
      [
        replyKey("GET", "https://pypi.org/simple/vd-synthetic-wheel/"),
        {
          status: 200,
          body: {
            files: [
              {
                filename: "vd_synthetic_wheel-1.0.0-py3-none-any.whl",
                "upload-time": "2024-01-01T00:00:00Z",
              },
              {
                filename: "vd_synthetic_wheel-2.0.0-py3-none-any.whl",
                "upload-time": "2025-01-01T00:00:00Z",
              },
            ],
          },
        },
      ],
      [
        replyKey("GET", "https://pypi.org/pypi/vd-synthetic-wheel/json"),
        { status: 200, body: { info: {} } },
      ],
      [
        replyKey("POST", OSV_QUERY, {
          package: { name: "vd-synthetic-wheel", ecosystem: "PyPI" },
          version: "1.0.0",
        }),
        NO_VULNS,
      ],
      [
        replyKey("POST", OSV_QUERY, { package: { name: "vd-synthetic-wheel", ecosystem: "PyPI" } }),
        NO_VULNS,
      ],
    ]);
    const wheel = {
      ...node("vd-synthetic-wheel", ["app", "vd-synthetic-wheel"]),
      ecosystem: "pypi" as const,
      version: "1.0.0",
    };
    const result = await checkTree(engine(pypi), { nodes: [wheel], previous: new Set() });
    expect(result.findings).toEqual([]);
    expect(exactRange(wheel)).toBe("==1.0.0");
    expect(exactRange({ ecosystem: "npm", version: "1.0.0" })).toBe("1.0.0");
  });

  it("combine junta achados sem repetir e mantém a primeira sugestão", () => {
    const finding = { code: "LOOKALIKE" as const, package: "a", path: ["a"], evidence: {} };
    const combined = combine([
      { decision: "deny", findings: [finding], suggestion: { name: "b" }, offline: false },
      { decision: "deny", findings: [finding], offline: true },
      { decision: "allow", findings: [], offline: false },
    ]);
    expect(combined).toEqual({
      decision: "deny",
      findings: [finding],
      suggestion: { name: "b" },
      offline: true,
    });
  });
});

describe("OSV em lote", () => {
  const ghsaMalware = {
    id: "GHSA-aaaa-bbbb-cccc",
    aliases: ["MAL-2026-1"],
    database_specific: { cwe_ids: ["CWE-506"] },
  };
  const osvReplies = new Map<string, Reply>([
    [
      replyKey("POST", OSV_QUERY, { package: { name: "a", ecosystem: "npm" }, version: "1.0.0" }),
      { status: 200, body: { vulns: [ghsaMalware] } },
    ],
    [
      replyKey("POST", OSV_QUERY, { package: { name: "b", ecosystem: "npm" }, version: "2.0.0" }),
      NO_VULNS,
    ],
  ]);

  it("busca o detalhe do GHSA para achar o malware", async () => {
    const client = new OsvClient({
      fetch: fakeFetch(osvReplies),
      cache: new MemoryCache(),
      timeoutMs: 1000,
    });
    const [a, b] = await client.queryBatch([
      { ecosystem: "npm", name: "a", version: "1.0.0" },
      { ecosystem: "npm", name: "b", version: "2.0.0" },
    ]);
    expect(a?.map(isMalware)).toEqual([true]);
    expect(b).toEqual([]);
  });

  it("resultado com outra página cai na consulta individual", async () => {
    let single = 0;
    const inner = fakeFetch(osvReplies);
    const client = new OsvClient({
      fetch: async (url, init) => {
        if (url.endsWith("/querybatch")) {
          return new Response(JSON.stringify({ results: [{ vulns: [], next_page_token: "x" }] }));
        }
        single++;
        return inner(url, init);
      },
      cache: new MemoryCache(),
      timeoutMs: 1000,
    });
    const [a] = await client.queryBatch([{ ecosystem: "npm", name: "a", version: "1.0.0" }]);
    expect(single).toBeGreaterThan(0);
    expect(a?.map((v) => v.id)).toEqual(["GHSA-aaaa-bbbb-cccc"]);
  });
});

describe("scan", () => {
  const nodes = [
    node("vd-synthetic-top", ["vd-synthetic-top"]),
    node("vd-synthetic-evil", ["vd-synthetic-top", "vd-synthetic-evil"]),
    node("vd-synthetic-mid", ["vd-synthetic-mid"], { version: "9.9.9" }),
    node("lib", ["lib"], { source: "git" }),
  ];
  const vulnerable = new Map([
    ...replies,
    [
      replyKey("POST", OSV_QUERY, {
        package: { name: "vd-synthetic-mid", ecosystem: "npm" },
        version: "9.9.9",
      }),
      { status: 200, body: { vulns: [{ id: "GHSA-1111-2222-3333" }] } },
    ],
  ]);

  it("malware bloqueia, vulnerabilidade comum só informa", async () => {
    const report = await scan(engine(vulnerable), nodes);
    expect(report.findings.map((f) => [f.code, f.package])).toEqual([
      ["KNOWN_MALWARE", "vd-synthetic-evil"],
    ]);
    expect(report.vulnerabilities).toEqual([
      {
        package: "vd-synthetic-mid",
        version: "9.9.9",
        path: ["vd-synthetic-mid"],
        ids: ["GHSA-1111-2222-3333"],
      },
    ]);
    expect(report.unverified).toEqual([{ package: "lib", version: "1.5.0", source: "git" }]);
    expect(report).toMatchObject({ checked: 4, offline: false });
  });

  it("sem rede usa só a base local", async () => {
    const offline = new Engine({
      fetch: fakeFetch(new Map()),
      base: testBase({ maliciousNpm: "vd-synthetic-top\t1.5.0\n" }),
      now: () => NOW,
      offline: true,
    });
    const report = await scan(offline, nodes);
    expect(report.findings.map((f) => f.package)).toEqual(["vd-synthetic-top"]);
    expect(report.offline).toBe(true);
  });
});

describe("pacote legítimo que já foi sequestrado (ADR-0022)", () => {
  const MAL: Reply = { status: 200, body: { vulns: [{ id: "MAL-2026-90010" }] } };
  const setup = (versions: Record<string, string>, online = true) => {
    const map = new Map(
      npmReplies(
        "vd-hijacked",
        { status: 200, body: packument("vd-hijacked", versions, daysAgo(900)) },
        5_000,
        { "1.4.0": NO_VULNS, "1.5.0": MAL, "*": MAL },
      ),
    );
    return new Engine({
      fetch: fakeFetch(online ? map : new Map()),
      cache: new MemoryCache(),
      base: testBase({ maliciousNpm: "vd-hijacked\n" }),
      now: () => NOW,
    });
  };
  const request = (range: string) => ({
    ecosystem: "npm" as const,
    name: "vd-hijacked",
    range,
    source: "registry" as const,
  });
  const old = manyVersions(6, 900);

  it("check: versão limpa passa, a do ataque não", async () => {
    expect((await setup(old).evaluate(request("1.4.0"))).findings).toEqual([]);
    const bad = await setup(old).evaluate(request("1.5.0"));
    expect(bad.findings.map((f) => f.code)).toEqual(["KNOWN_MALWARE"]);
  });

  it("check: pacote sem história, ou registry fora, continua condenado", async () => {
    for (const engine of [setup({ "1.4.0": daysAgo(900) }), setup(old, false)]) {
      const { findings } = await engine.evaluate(request("1.4.0"));
      expect(findings.map((f) => f.code)).toEqual(["KNOWN_MALWARE"]);
    }
  });

  it("scan: o mesmo critério para o que já está instalado", async () => {
    const at = (version: string) => [node("vd-hijacked", ["vd-hijacked"], { version })];
    expect((await scan(setup(old), at("1.4.0"))).findings).toEqual([]);
    expect((await scan(setup(old), at("1.5.0"))).findings).toHaveLength(1);
    expect((await scan(setup({ "1.4.0": daysAgo(900) }), at("1.4.0"))).findings).toHaveLength(1);
    expect((await scan(setup(old, false), at("1.4.0"))).findings).toHaveLength(1);
  });
});
