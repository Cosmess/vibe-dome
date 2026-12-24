import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Conteúdo de um arquivo, ou undefined se não existe. */
export function readText(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (/^(?:ENOENT|ENOTDIR)$/.test((error as NodeJS.ErrnoException).code ?? "")) return undefined;
    throw error;
  }
}

/** Primeira pasta, subindo a partir de `dir`, que tem um dos arquivos. */
export function findUp(dir: string, ...names: string[]): string | undefined {
  for (let at = dir; ; ) {
    if (names.some((name) => existsSync(join(at, name)))) return at;
    const parent = dirname(at);
    if (parent === at) return undefined;
    at = parent;
  }
}

const MAX_MEMBERS = 500;

/** Pastas de um padrão de workspace: `packages/*`, `apps/**`, `site`. */
export function expandMembers(
  root: string,
  patterns: readonly string[],
  manifest: string,
): string[] {
  const found = new Set<string>();
  const visit = (dir: string, parts: string[]): void => {
    if (found.size >= MAX_MEMBERS) return;
    const [part, ...rest] = parts;
    if (part === undefined) {
      if (existsSync(join(dir, manifest))) found.add(dir);
      return;
    }
    if (!/[*?[{]/.test(part)) {
      visit(join(dir, part), rest);
      return;
    }
    if (part === "**") visit(dir, rest);
    const pattern = new RegExp(
      `^${part
        .replace(/[.+^${}()|\\]/g, "\\$&")
        .replace(/\*+/g, ".*")
        .replace(/\?/g, ".")}$`,
    );
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === "node_modules" || entry.name.startsWith(".")) {
        continue;
      }
      if (part === "**") visit(join(dir, entry.name), parts);
      else if (pattern.test(entry.name)) visit(join(dir, entry.name), rest);
    }
  };
  for (const pattern of patterns) {
    if (!pattern.startsWith("!"))
      visit(root, pattern.replace(/^\.\//, "").split("/").filter(Boolean));
  }
  return [...found];
}
