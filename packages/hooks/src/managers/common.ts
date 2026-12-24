import { type Ecosystem, type PackageRequest, parseSpec, SpecError } from "@vibe-dome/core";
import { isDynamic } from "../shell/ast.ts";
import { type HookDenial, type InstallRequest, unreadable } from "../types.ts";

export interface ManagerContext {
  /** Pasta atual, ou null se um `cd` levou a um lugar que só se sabe em execução. */
  cwd: string | null;
  /** Resolve uma pasta a partir de outra; null se não dá para saber. */
  resolveDir(base: string | null, dir: string): string | null;
}

/** O que um gerenciador faz: instalações, negações e o comando que ele roda depois. */
export interface ManagerReading {
  installs: InstallRequest[];
  denials: HookDenial[];
  /** Comando que o gerenciador executa: `uv run X`, `npx X`. */
  run?: string[];
  /** Texto que o gerenciador passa ao shell: `npm exec -c "..."`. */
  shell?: string;
}

export const nothing = (): ManagerReading => ({ installs: [], denials: [] });

export const installing = (install: InstallRequest): ManagerReading => ({
  installs: [install],
  denials: [],
});

export function emptyInstall(
  manager: InstallRequest["manager"],
  cwd: string | null,
): InstallRequest {
  return {
    manager,
    ecosystem: manager === "npm" ? "npm" : "pypi",
    action: "install",
    packages: [],
    project: false,
    implicit: false,
    requirements: [],
    constraints: [],
    localProjects: [],
    scriptFiles: [],
    upgrade: false,
    scriptsOff: false,
    scriptsEnabled: false,
    global: false,
    cwd,
    after: {},
  };
}

export function readSpec(ecosystem: Ecosystem, text: string): PackageRequest {
  if (isDynamic(text)) throw unreadable("dynamic", text);
  try {
    return parseSpec(ecosystem, text);
  } catch (error) {
    if (error instanceof SpecError) throw unreadable("spec", text);
    throw error;
  }
}

const ARCHIVE = /\.(?:tgz|tar|tar\.gz|tar\.bz2|zip|whl)$/i;

/** Pasta do próprio usuário, e não um pacote: `.`, `./lib`, `.[dev]`, `C:\proj`. */
export function isLocalDir(text: string): boolean {
  const path = text.replace(/\[[^\]]*\]$/, "").replace(/^file:/, "");
  if (ARCHIVE.test(path)) return false;
  return /^(?:\.{1,2}(?:[/\\]|$)|[/\\~]|[A-Za-z]:[/\\])/.test(path);
}

/** Tudo que o comando lê do disco precisa de caminho e pasta conhecidos. */
export function requireKnownPaths(install: InstallRequest): void {
  const paths = [
    ...install.requirements,
    ...install.constraints,
    ...install.localProjects,
    ...install.scriptFiles,
  ];
  const dynamic = paths.find(isDynamic);
  if (dynamic !== undefined) throw unreadable("dynamic", dynamic);
  if (install.cwd === null && (install.project || paths.length > 0)) {
    throw unreadable("unknown_cwd", install.manager);
  }
}
