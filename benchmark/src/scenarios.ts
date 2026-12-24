// Respostas montadas para os casos sintéticos, a partir do `scenario` de cada caso.
// As datas contam de NOW, pouco depois da gravação das fixtures reais.

import { createLocalBase, type LocalBase } from "../../packages/core/src/base/local-base.ts";
import type { ResolvedTree } from "../../packages/core/src/tree/npm.ts";
import type { TreeNode } from "../../packages/core/src/tree/types.ts";
import { OSV_QUERY, type Reply, replyKey } from "./fake-fetch.ts";

export const NOW = new Date("2026-12-23T23:30:00Z");
const DAY = 86_400_000;
export const daysAgo = (days: number): string => new Date(NOW.getTime() - days * DAY).toISOString();

const REGISTRY = "https://registry.npmjs.org";
const DOWNLOADS = "https://api.npmjs.org/downloads/point/last-week";

export const NO_VULNS: Reply = { status: 200, body: {} };

export function packument(
  name: string,
  versions: Record<string, string>,
  created?: string,
): unknown {
  const times = Object.values(versions).sort();
  const latest = Object.entries(versions)
    .sort((a, b) => a[1].localeCompare(b[1]))
    .at(-1)?.[0];
  return {
    name,
    "dist-tags": { latest },
    time: { created: created ?? times[0], modified: times.at(-1), ...versions },
    versions: Object.fromEntries(Object.keys(versions).map((v) => [v, { version: v }])),
  };
}

/** Packument, downloads e consultas ao OSV (`*` é a consulta pelo pacote inteiro). */
export function npmReplies(
  name: string,
  doc: Reply,
  downloads: number,
  osv: Record<string, Reply>,
): [string, Reply][] {
  const out: [string, Reply][] = [
    [replyKey("GET", `${REGISTRY}/${name.replace("/", "%2F")}`), doc],
    [replyKey("GET", `${DOWNLOADS}/${name}`), { status: 200, body: { downloads } }],
  ];
  for (const [version, reply] of Object.entries(osv)) {
    const body: Record<string, unknown> = { package: { name, ecosystem: "npm" } };
    if (version !== "*") body.version = version;
    out.push([replyKey("POST", OSV_QUERY, body), reply]);
  }
  return out;
}

/** Versões 1.0.0, 1.1.0... publicadas a cada 30 dias, a primeira há `firstDaysAgo`. */
export const manyVersions = (count: number, firstDaysAgo: number): Record<string, string> =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`1.${i}.0`, daysAgo(firstDaysAgo - i * 30)]),
  );

/** Pacote antigo, com várias versões e muito uso: passa em todas as regras. */
function established(
  name: string,
  extra: Record<string, string> = {},
  osv: Record<string, Reply> = {},
) {
  const versions = { ...manyVersions(6, 900), ...extra };
  return npmReplies(name, { status: 200, body: packument(name, versions, daysAgo(900)) }, 500_000, {
    "*": NO_VULNS,
    ...osv,
  });
}

const node = (name: string, version: string, path: string[]): TreeNode => ({
  ecosystem: "npm",
  name,
  version,
  source: "registry",
  path,
  hasInstallScript: false,
});

export interface Scenario {
  replies: [string, Reply][];
  /** Árvore que o gerenciador devolveria (com o corte de data já aplicado). */
  tree?: ResolvedTree;
}

const MAL: Reply = {
  status: 200,
  body: { vulns: [{ id: "MAL-2026-90001", aliases: [], database_specific: {} }] },
};

export const SCENARIOS: Record<string, Scenario> = {
  "synthetic-malformed-response": {
    replies: [
      [replyKey("GET", `${REGISTRY}/vd-synthetic-malformed`), { status: 200, raw: "<html>oops" }],
      [
        replyKey("GET", `${DOWNLOADS}/vd-synthetic-malformed`),
        { status: 200, body: { downloads: 5 } },
      ],
    ],
  },
  "synthetic-npm-fake-scope": {
    replies: npmReplies(
      "@axios/axios",
      { status: 200, body: packument("@axios/axios", { "1.0.0": daysAgo(10) }) },
      3,
      { "1.0.0": NO_VULNS, "*": NO_VULNS },
    ),
  },
  "synthetic-npm-fresh-version-explicit": {
    replies: npmReplies(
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
  },
  "synthetic-npm-new-package": {
    replies: npmReplies(
      "vd-synthetic-brand-new",
      { status: 200, body: packument("vd-synthetic-brand-new", { "0.1.0": daysAgo(5) }) },
      12,
      { "0.1.0": NO_VULNS, "*": NO_VULNS },
    ),
  },
  "synthetic-npm-not-found": {
    replies: npmReplies("vd-synthetic-nonexistent-helper", { status: 404 }, 0, { "*": NO_VULNS }),
  },
  "synthetic-npm-types-typo": {
    replies: npmReplies("@types/nod", { status: 404 }, 0, { "*": NO_VULNS }),
  },
  "synthetic-osv-down": {
    replies: npmReplies(
      "vd-synthetic-ordinary",
      { status: 200, body: packument("vd-synthetic-ordinary", manyVersions(8, 800)) },
      40_000,
      { "1.7.0": { status: 503 }, "*": { status: 503 } },
    ),
  },
  "synthetic-pypi-sdist-only": {
    replies: [
      [
        replyKey("GET", "https://pypi.org/simple/vd-synthetic-sdist-only/"),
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
        replyKey("GET", "https://pypi.org/pypi/vd-synthetic-sdist-only/json"),
        { status: 200, body: { info: { summary: "x" } } },
      ],
      [
        replyKey("POST", OSV_QUERY, {
          package: { name: "vd-synthetic-sdist-only", ecosystem: "PyPI" },
          version: "0.3.0",
        }),
        NO_VULNS,
      ],
      [
        replyKey("POST", OSV_QUERY, {
          package: { name: "vd-synthetic-sdist-only", ecosystem: "PyPI" },
        }),
        NO_VULNS,
      ],
    ],
  },
  // A dependência indireta tem 2.4.0 de 1 dia e 2.3.0 de 30 dias, ambas no range; o
  // gerenciador, com o corte de data, escolhe a 2.3.0.
  "synthetic-npm-fresh-transitive-cutoff": {
    replies: [
      ...established("vd-synthetic-popular-app", {}, { "1.5.0": NO_VULNS }),
      ...established(
        "vd-synthetic-dep",
        { "2.3.0": daysAgo(30), "2.4.0": daysAgo(1) },
        { "2.3.0": NO_VULNS },
      ),
    ],
    tree: {
      nodes: [
        node("vd-synthetic-popular-app", "1.5.0", ["vd-synthetic-popular-app"]),
        node("vd-synthetic-dep", "2.3.0", ["vd-synthetic-popular-app", "vd-synthetic-dep"]),
      ],
      previous: new Set(),
    },
  },
  "synthetic-npm-malicious-third-level": {
    replies: [
      ...established("vd-synthetic-top", {}, { "1.5.0": NO_VULNS }),
      ...established("vd-synthetic-mid", {}, { "1.5.0": NO_VULNS }),
      ...established("vd-synthetic-evil", {}, { "1.5.0": MAL, "*": MAL }),
    ],
    tree: {
      nodes: [
        node("vd-synthetic-top", "1.5.0", ["vd-synthetic-top"]),
        node("vd-synthetic-mid", "1.5.0", ["vd-synthetic-top", "vd-synthetic-mid"]),
        node("vd-synthetic-evil", "1.5.0", [
          "vd-synthetic-top",
          "vd-synthetic-mid",
          "vd-synthetic-evil",
        ]),
      ],
      previous: new Set(),
    },
  },
};

/** Base dos sintéticos: os populares que os cenários citam. */
export function syntheticBase(): LocalBase {
  return createLocalBase({
    popular: {
      npm: {
        period: "week",
        entries: [
          ["axios", 151_491_174],
          ["@types/node", null],
          ["vd-synthetic-popular", 2_000_000],
        ],
      },
      pypi: { period: "30d", entries: [] },
    },
    malicious: { npm: "", pypi: "" },
    importNames: { pypi: [] },
  });
}
