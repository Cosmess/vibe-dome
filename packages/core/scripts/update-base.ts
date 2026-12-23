// Atualiza a base local do core (packages/core/data): pacotes populares e maliciosos.
//
// Fontes:
// - npm populares: nomes de wooorm/npm-high-impact (MIT), na ordem da lista, com os
//   downloads da última semana pela API oficial (api.npmjs.org); desconhecidos (null)
//   para pacotes com escopo, que a API em lote não aceita.
// - PyPI populares: hugovk/top-pypi-packages (downloads de 30 dias, BigQuery do PyPI).
// - Maliciosos: ossf/malicious-packages (Apache-2.0), pasta osv/malicious. Só os nomes,
//   lidos da árvore do git sem baixar os arquivos; para pacotes populares, lê o registro
//   para guardar só as versões afetadas (um popular sequestrado não é condenado inteiro).
//
// Só metadados: nada é instalado e nenhum código de pacote é baixado.
// Uso (Node 22.18+ e git): pnpm --filter @vibe-dome/core run update-base

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
const USER_AGENT = "vibe-dome-base-updater (+https://github.com/Cosmess/vibe-dome)";
const NPM_TOP = 5_000;
const NPM_HIGH_IMPACT = "https://raw.githubusercontent.com/wooorm/npm-high-impact/main/lib/top.js";
const PYPI_TOP = "https://hugovk.github.io/top-pypi-packages/top-pypi-packages-30-days.min.json";
const MALICIOUS_REPO = "https://github.com/ossf/malicious-packages.git";

async function get(url: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      headers: { "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(60_000),
    });
    if (response.ok || response.status === 404 || attempt >= 4) return response;
    await new Promise((resolve) => setTimeout(resolve, 2_000 * attempt));
  }
}

async function getJson(url: string): Promise<unknown> {
  const response = await get(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

function canonicalPypi(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, "-");
}

async function npmPopular(): Promise<[string, number | null][]> {
  const source = await (await get(NPM_HIGH_IMPACT)).text();
  const names = [...source.matchAll(/^\s+'([^']+)',?$/gm)]
    .map((m) => m[1] as string)
    .slice(0, NPM_TOP);
  // A API em lote não aceita pacotes com escopo, e consultá-los um a um esbarra no
  // limite de taxa. Para eles, os downloads ficam desconhecidos (null).
  const downloads = new Map<string, number>();
  const unscoped = names.filter((n) => !n.startsWith("@"));
  for (let i = 0; i < unscoped.length; i += 128) {
    const batch = unscoped.slice(i, i + 128);
    const body = (await getJson(
      `https://api.npmjs.org/downloads/point/last-week/${batch.join(",")}`,
    )) as Record<string, { downloads?: number } | null>;
    for (const name of batch) {
      const value = body[name]?.downloads;
      if (typeof value === "number") downloads.set(name, value);
    }
  }
  return names.map((name) => [name, downloads.get(name) ?? null]);
}

async function pypiPopular(): Promise<{ lastUpdate: string; entries: [string, number][] }> {
  const body = (await getJson(PYPI_TOP)) as {
    last_update: string;
    rows: { project: string; download_count: number }[];
  };
  return {
    lastUpdate: body.last_update,
    entries: body.rows.map((row) => [canonicalPypi(row.project), row.download_count]),
  };
}

interface OsvRecord {
  withdrawn?: string;
  affected?: {
    package?: { name?: string };
    versions?: string[];
    ranges?: { events?: { introduced?: string; fixed?: string; last_affected?: string }[] }[];
  }[];
}

/**
 * Versões afetadas como tokens: versão exata (`1.14.1`) ou faixa (`[1.0.0,1.2.11)`, com
 * `)` para `fixed` e `]` para `last_affected`). Devolve null quando o registro cobre o
 * pacote inteiro (introduzido em 0, sem fim) ou não diz quais versões.
 */
function affectedTokens(record: OsvRecord): string[] | null {
  const tokens = new Set<string>();
  for (const affected of record.affected ?? []) {
    for (const range of affected.ranges ?? []) {
      let start: string | undefined;
      for (const event of range.events ?? []) {
        if (event.introduced !== undefined) start = event.introduced;
        else if (start !== undefined && event.fixed !== undefined) {
          tokens.add(`[${start},${event.fixed})`);
          start = undefined;
        } else if (start !== undefined && event.last_affected !== undefined) {
          tokens.add(`[${start},${event.last_affected}]`);
          start = undefined;
        }
      }
      if (start === "0") return null;
      if (start !== undefined) tokens.add(`[${start},)`);
    }
    for (const version of affected.versions ?? []) tokens.add(version);
  }
  return tokens.size > 0 ? [...tokens].sort() : null;
}

function malicious(
  repo: string,
  ecosystem: "npm" | "pypi",
  popular: Set<string>,
  canonical: (name: string) => string,
): string[] {
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 1 << 30 });
  const paths = git("ls-tree", "-r", "--name-only", "HEAD", `osv/malicious/${ecosystem}`)
    .split("\n")
    .filter((p) => p.endsWith(".json"));
  const byName = new Map<string, string[]>();
  for (const path of paths) {
    const name = path.split("/").slice(3, -1).join("/");
    if (!name) continue;
    const key = canonical(name);
    byName.set(key, [...(byName.get(key) ?? []), path]);
  }
  const lines: string[] = [];
  for (const [name, files] of byName) {
    if (!popular.has(name)) {
      lines.push(name);
      continue;
    }
    // Popular: guarda só as versões afetadas, lendo cada registro.
    const versions = new Set<string>();
    let whole = false;
    for (const file of files) {
      const record = JSON.parse(git("show", `HEAD:${file}`)) as OsvRecord;
      if (record.withdrawn) continue;
      const affected = affectedTokens(record);
      if (affected === null) whole = true;
      else for (const v of affected) versions.add(v);
    }
    if (whole) {
      console.warn(`aviso: ${ecosystem} ${name} é popular e tem registro do pacote inteiro`);
      lines.push(name);
    } else if (versions.size > 0) {
      lines.push(`${name}\t${[...versions].sort().join(",")}`);
    }
  }
  return lines.sort();
}

function writeMalicious(ecosystem: string, lines: string[], commit: string, at: string): void {
  const header = [
    `# vibe-dome: pacotes maliciosos (${ecosystem})`,
    "# Fonte: ossf/malicious-packages (Apache-2.0), osv/malicious",
    `# Commit: ${commit}`,
    `# Gerado em: ${at}`,
    "# Formato: nome canônico, ou nome<TAB>versões ou faixas afetadas, separadas por vírgula",
  ];
  writeFileSync(
    join(DATA_DIR, `malicious-${ecosystem}.txt`),
    `${[...header, ...lines].join("\n")}\n`,
  );
}

interface PopularFile {
  source: string;
  generatedAt: string;
  period: "week" | "30d";
  entries: [string, number | null][];
}

/** Uma entrada por linha, para que cada atualização gere uma diferença pequena no git. */
function writePopular(ecosystem: string, file: PopularFile): void {
  const lines = file.entries.map(
    ([name, downloads]) => `    [${JSON.stringify(name)}, ${JSON.stringify(downloads)}]`,
  );
  const text = [
    "{",
    `  "source": ${JSON.stringify(file.source)},`,
    `  "generatedAt": ${JSON.stringify(file.generatedAt)},`,
    `  "period": ${JSON.stringify(file.period)},`,
    '  "entries": [',
    lines.join(",\n"),
    "  ]",
    "}",
    "",
  ].join("\n");
  writeFileSync(join(DATA_DIR, `popular-${ecosystem}.json`), text);
}

async function main(): Promise<void> {
  const at = new Date().toISOString();

  const npm = await npmPopular();
  writePopular("npm", {
    source: "wooorm/npm-high-impact (MIT); downloads de api.npmjs.org, última semana",
    generatedAt: at,
    period: "week",
    entries: npm,
  });
  const pypi = await pypiPopular();
  writePopular("pypi", {
    source: `hugovk/top-pypi-packages, 30 dias (atualizado em ${pypi.lastUpdate})`,
    generatedAt: at,
    period: "30d",
    entries: pypi.entries,
  });
  console.log(`populares: npm ${npm.length}, pypi ${pypi.entries.length}`);

  const repo = mkdtempSync(join(tmpdir(), "vibe-dome-malicious-"));
  try {
    execFileSync(
      "git",
      [
        "clone",
        "--quiet",
        "--filter=blob:none",
        "--no-checkout",
        "--depth",
        "1",
        MALICIOUS_REPO,
        repo,
      ],
      { stdio: "inherit" },
    );
    const commit = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    const npmLines = malicious(repo, "npm", new Set(npm.map(([n]) => n)), (n) => n.toLowerCase());
    writeMalicious("npm", npmLines, commit, at);
    const pypiLines = malicious(repo, "pypi", new Set(pypi.entries.map(([n]) => n)), canonicalPypi);
    writeMalicious("pypi", pypiLines, commit, at);
    console.log(`maliciosos: npm ${npmLines.length}, pypi ${pypiLines.length} (commit ${commit})`);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

await main();
