// Leitura da árvore que o projeto já tem, para o `scan` e para o incremental.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { canonicalName } from "./names.ts";
import { ResolutionError } from "./process.ts";
import { parseNpmLock } from "./tree/npm.ts";
import type { TreeNode } from "./tree/types.ts";
import type { Ecosystem, PackageSource } from "./types.ts";

/** Pacotes do uv.lock, sem o próprio projeto (fonte `editable`, `virtual` ou pasta). */
export function parseUvLock(text: string): TreeNode[] {
  const nodes: TreeNode[] = [];
  for (const block of text.split(/^\[\[package\]\]\s*$/m).slice(1)) {
    const body = block.split(/^\[/m)[0] ?? block;
    const name = /^name\s*=\s*"([^"]+)"/m.exec(body)?.[1];
    const version = /^version\s*=\s*"([^"]+)"/m.exec(body)?.[1];
    const source = /^source\s*=\s*\{\s*(\w+)\s*=\s*"([^"]*)"/m.exec(body);
    if (!name || !version) continue;
    const kind = source?.[1];
    if (kind === "editable" || kind === "virtual" || kind === "directory" || kind === "path") {
      continue;
    }
    let from: PackageSource = "registry";
    if (kind === "git") from = "git";
    else if (kind === "url") from = "url";
    else if (kind === "registry" && !source?.[2]?.startsWith("https://pypi.org/")) from = "url";
    nodes.push({
      ecosystem: "pypi",
      name: canonicalName("pypi", name),
      version,
      source: from,
      path: [canonicalName("pypi", name)],
      hasInstallScript: false,
    });
  }
  return nodes;
}

/** Linhas `nome==versão` de um requirements.txt; o resto não é fixo e fica de fora. */
export function parseRequirements(text: string): TreeNode[] {
  const nodes: TreeNode[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, "").trim();
    const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*===?\s*([^\s;]+)/.exec(line);
    if (!m?.[1] || !m[2]) continue;
    const name = canonicalName("pypi", m[1]);
    nodes.push({
      ecosystem: "pypi",
      name,
      version: m[2],
      source: "registry",
      path: [name],
      hasInstallScript: false,
    });
  }
  return nodes;
}

export interface ProjectTree {
  ecosystem: Ecosystem;
  /** Arquivo de onde a árvore saiu. */
  file: string;
  nodes: TreeNode[];
}

/** Árvores do projeto: package-lock.json; uv.lock ou, sem ele, requirements.txt. */
export async function readProject(dir: string): Promise<ProjectTree[]> {
  const trees: ProjectTree[] = [];
  const npmLock = join(dir, "package-lock.json");
  if (existsSync(npmLock)) {
    let lock: unknown;
    try {
      lock = JSON.parse(await readFile(npmLock, "utf8"));
    } catch (error) {
      throw new ResolutionError(`package-lock.json: ${(error as Error).message}`);
    }
    trees.push({ ecosystem: "npm", file: "package-lock.json", nodes: parseNpmLock(lock) });
  }
  const uvLock = join(dir, "uv.lock");
  const requirements = join(dir, "requirements.txt");
  if (existsSync(uvLock)) {
    const nodes = parseUvLock(await readFile(uvLock, "utf8"));
    trees.push({ ecosystem: "pypi", file: "uv.lock", nodes });
  } else if (existsSync(requirements)) {
    const nodes = parseRequirements(await readFile(requirements, "utf8"));
    trees.push({ ecosystem: "pypi", file: "requirements.txt", nodes });
  }
  return trees;
}
