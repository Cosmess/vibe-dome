// Grava o plugin montado como um commit na branch local `plugin`, a que o marketplace.json
// aponta (ADR-0023). Não envia nada: publicar é o `git push origin plugin`, feito por uma
// pessoa. Não mexe na branch atual nem nos arquivos. Rode depois de `pnpm build:plugin`.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const plugin = join(root, "plugins", "claude-code");
const temporary = mkdtempSync(join(tmpdir(), "vibe-dome-plugin-"));

function git(...args: string[]): string {
  return execFileSync("git", args, {
    cwd: plugin,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_DIR: git.dir,
      GIT_WORK_TREE: plugin,
      GIT_INDEX_FILE: join(temporary, "index"),
    },
  }).trim();
}
git.dir = execFileSync("git", ["rev-parse", "--absolute-git-dir"], {
  cwd: root,
  encoding: "utf8",
}).trim();

function revision(name: string): string | undefined {
  try {
    return git("rev-parse", "--verify", "--quiet", name);
  } catch {
    return undefined;
  }
}

try {
  if (execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }) !== "") {
    throw new Error("há mudanças sem commit: o plugin precisa sair de um commit da main");
  }
  // -f: o que é gerado está no .gitignore da main.
  git("add", "-f", "-A", ".");
  const files = git("ls-files").split("\n");
  for (const needed of [
    "runtime/hooks/dist/claude-code/bin.js",
    "agents/vibe-dome.md",
    "LICENSE",
  ]) {
    if (!files.includes(needed)) throw new Error(`falta ${needed}: rode pnpm build:plugin`);
  }
  const { version } = JSON.parse(
    readFileSync(join(plugin, ".claude-plugin", "plugin.json"), "utf8"),
  ) as { version: string };
  const source = git("rev-parse", "--short", "HEAD");
  const parent = revision("refs/remotes/origin/plugin") ?? revision("refs/heads/plugin");
  const message = `chore(plugin): monta a versão ${version} a partir de ${source}`;
  const tree = git("write-tree");
  const commit = git("commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", message);
  git("update-ref", "refs/heads/plugin", commit);
  console.log(`branch local plugin: ${commit.slice(0, 7)} (${files.length} arquivos, ${version})`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
