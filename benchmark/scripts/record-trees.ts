// Grava saídas reais de resolução de árvore para os testes dos leitores do core.
//
// Só pacotes populares e conferidos. Nada é instalado: npm com `--package-lock-only
// --ignore-scripts`, pip com `--dry-run` e uv com `pip compile`, sempre com corte de
// 3 dias e só wheels no Python. Cada saída é reduzida aos campos que os leitores usam.
//
// Uso (exige npm, python3 com pip 25.3 ou superior e uv no PATH):
//   node benchmark/scripts/record-trees.ts

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "trees");
const BEFORE = new Date(Date.now() - 3 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const pick = (o: Obj, keys: string[]): Obj =>
  Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

function write(name: string, content: string): void {
  writeFileSync(join(OUT, name), content);
  console.log(`gravado ${name}`);
}

function npmTree(): void {
  const dir = mkdtempSync(join(tmpdir(), "vibe-dome-trees-"));
  try {
    const manifest = {
      name: "vibe-dome-tree-fixture",
      version: "0.0.0",
      private: true,
      dependencies: { axios: "^1.0.0", esbuild: "^0.28.0", debug: "^2.6.9" },
    };
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
    execFileSync(
      "npm",
      [
        "install",
        "--package-lock-only",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        `--before=${BEFORE}`,
        "--registry=https://registry.npmjs.org/",
      ],
      { cwd: dir, stdio: "inherit" },
    );
    const lock = JSON.parse(readFileSync(join(dir, "package-lock.json"), "utf8")) as Obj;
    const packages: Obj = {};
    for (const [location, entry] of Object.entries(lock.packages as Obj)) {
      if (!isObj(entry)) continue;
      packages[location] = pick(entry, [
        "name",
        "version",
        "resolved",
        "link",
        "hasInstallScript",
        "optional",
        "dependencies",
        "optionalDependencies",
        "peerDependencies",
      ]);
    }
    const trimmed = { lockfileVersion: lock.lockfileVersion, recordedBefore: BEFORE, packages };
    write("npm-package-lock.json", `${JSON.stringify(trimmed, null, 2)}\n`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function pipReport(): void {
  const dir = mkdtempSync(join(tmpdir(), "vibe-dome-trees-"));
  try {
    execFileSync("python3", ["-m", "venv", join(dir, "venv")], { stdio: "inherit" });
    const report = join(dir, "report.json");
    execFileSync(
      join(dir, "venv", "bin", "python"),
      [
        "-m",
        "pip",
        "--isolated",
        "--disable-pip-version-check",
        "install",
        "--dry-run",
        "--quiet",
        "--report",
        report,
        "--only-binary",
        ":all:",
        "--uploaded-prior-to",
        BEFORE,
        "--index-url",
        "https://pypi.org/simple",
        "requests",
      ],
      { cwd: dir, stdio: "inherit" },
    );
    const raw = JSON.parse(readFileSync(report, "utf8")) as Obj;
    const install = (raw.install as Obj[]).map((item) => ({
      requested: item.requested,
      is_direct: item.is_direct,
      download_info: pick(item.download_info as Obj, ["url"]),
      metadata: pick(item.metadata as Obj, ["name", "version", "requires_dist"]),
    }));
    const trimmed = { version: raw.version, recordedBefore: BEFORE, install };
    write("pip-report.json", `${JSON.stringify(trimmed, null, 2)}\n`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function uvCompile(): void {
  const dir = mkdtempSync(join(tmpdir(), "vibe-dome-trees-"));
  try {
    const input = join(dir, "requirements.in");
    writeFileSync(input, "requests\nflask\n");
    const out = execFileSync(
      "uv",
      [
        "pip",
        "compile",
        input,
        "--only-binary",
        ":all:",
        "--exclude-newer",
        BEFORE,
        "--default-index",
        "https://pypi.org/simple",
        "--no-config",
        "--no-header",
        "--quiet",
      ],
      { cwd: dir, encoding: "utf8" },
    );
    // O caminho do arquivo temporário aparece nas anotações; troca por um nome fixo.
    write("uv-compile.txt", out.split(input).join("requirements.in"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

npmTree();
pipReport();
uvCompile();
