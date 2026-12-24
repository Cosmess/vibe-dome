// Árvore do npm: `npm install --package-lock-only --ignore-scripts --before` numa pasta
// temporária (SPEC, "Árvore npm"). O npm só lê packuments; não baixa tarball nem
// executa script. Conferido no npm 12.2: com cache vazio, nenhum .tgz entra no cache.

import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { errorTail, ResolutionError, type Runner } from "../process.ts";
import type { PackageSource } from "../types.ts";
import { nodeKey, type TreeNode, type TreeSpec } from "./types.ts";

export const NPM_REGISTRY = "https://registry.npmjs.org/";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const DEP_FIELDS = [
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
  "devDependencies",
] as const;

/** Nome válido no npm (com ou sem escopo). */
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/i;
/** Faixa, versão ou tag; sem `:` nem `/`, que abririam git, arquivo ou alias. */
const NPM_RANGE = /^[\w\s.*^~<>=|+-]*$/;

export function validNpmSpec(spec: TreeSpec): boolean {
  return NPM_NAME.test(spec.name) && (spec.range === undefined || NPM_RANGE.test(spec.range));
}

/** O endereço do registry é o deste nome e versão? Um lockfile adulterado aponta para outro. */
function ownTarball(resolved: string, base: string, name: string, version: unknown): boolean {
  const path = resolved
    .slice(base.length)
    .replace(/[?#].*$/, "")
    .replace(/%2f/i, "/");
  return path.toLowerCase() === `${name}/-/${name.split("/").at(-1)}-${version}.tgz`.toLowerCase();
}

function sourceOf(entry: Obj, name: string, registry: string): PackageSource {
  if (entry.link === true) return "file";
  const resolved = typeof entry.resolved === "string" ? entry.resolved : null;
  if (resolved === null) return "registry"; // empacotado no pai (inBundle) ou sem rede
  const base = [registry, NPM_REGISTRY].find((r) => resolved.startsWith(r));
  if (base !== undefined) {
    return ownTarball(resolved, base, name, entry.version) ? "registry" : "url";
  }
  if (/^(git\+|git:|github:|gitlab:|bitbucket:)/.test(resolved)) return "git";
  if (resolved.startsWith("file:")) return "file";
  return "url";
}

function nameAt(location: string, entry: Obj): string {
  if (typeof entry.name === "string") return entry.name;
  const index = location.lastIndexOf("node_modules/");
  return index === -1 ? location : location.slice(index + "node_modules/".length);
}

/** Onde o Node encontraria `dep` a partir de `location` (sobe pelos node_modules). */
function locate(packages: Obj, location: string, dep: string): string | null {
  let base = location;
  for (;;) {
    const candidate = base === "" ? `node_modules/${dep}` : `${base}/node_modules/${dep}`;
    if (isObj(packages[candidate])) return candidate;
    if (base === "") return null;
    const index = base.lastIndexOf("/node_modules/");
    base = index === -1 ? "" : base.slice(0, index);
  }
}

/**
 * Lê `packages` do package-lock (versões 2 e 3). Cada nó recebe o caminho mais curto a
 * partir da raiz. Pastas do próprio projeto (workspaces, `link`) não viram nó.
 */
export function parseNpmLock(lock: unknown, registry = NPM_REGISTRY): TreeNode[] {
  if (!isObj(lock) || !isObj(lock.packages)) {
    throw new ResolutionError("package-lock without `packages` (version 1 is not supported)");
  }
  const packages = lock.packages;
  const paths = new Map<string, string[]>([["", []]]);
  const queue = [""];
  while (queue.length > 0) {
    const location = queue.shift() as string;
    const entry = packages[location];
    if (!isObj(entry)) continue;
    // Link aponta para a pasta real (workspace); as dependências estão lá.
    const real =
      entry.link === true && typeof entry.resolved === "string" ? entry.resolved : location;
    const realEntry = isObj(packages[real]) ? (packages[real] as Obj) : entry;
    const fields = location === "" || real !== location ? DEP_FIELDS : DEP_FIELDS.slice(0, 3);
    for (const field of fields) {
      const deps = realEntry[field];
      if (!isObj(deps)) continue;
      for (const dep of Object.keys(deps)) {
        const child = locate(packages, real, dep);
        if (child === null || paths.has(child)) continue;
        const parentPath = paths.get(location) ?? [];
        const childEntry = packages[child] as Obj;
        const isLink = childEntry.link === true;
        paths.set(child, isLink ? parentPath : [...parentPath, nameAt(child, childEntry)]);
        queue.push(child);
      }
    }
  }

  const nodes: TreeNode[] = [];
  for (const [location, entry] of Object.entries(packages)) {
    if (location === "" || !isObj(entry) || entry.link === true) continue;
    if (!location.includes("node_modules/")) continue; // pasta de workspace
    const version = typeof entry.version === "string" ? entry.version : null;
    if (version === null) continue;
    const name = nameAt(location, entry);
    nodes.push({
      ecosystem: "npm",
      name,
      version,
      source: sourceOf(entry, name, registry),
      path: paths.get(location) ?? [name],
      hasInstallScript: entry.hasInstallScript === true,
    });
  }
  return nodes;
}

/** Chaves `nome@versão` de um package-lock qualquer (versões 1 a 3), para o incremental. */
export function npmLockKeys(lock: unknown): Set<string> {
  const keys = new Set<string>();
  if (!isObj(lock)) return keys;
  if (isObj(lock.packages)) {
    for (const [location, entry] of Object.entries(lock.packages)) {
      if (location === "" || !isObj(entry) || typeof entry.version !== "string") continue;
      keys.add(nodeKey({ name: nameAt(location, entry), version: entry.version }));
    }
    return keys;
  }
  const walk = (deps: unknown) => {
    if (!isObj(deps)) return;
    for (const [name, entry] of Object.entries(deps)) {
      if (!isObj(entry)) continue;
      if (typeof entry.version === "string") keys.add(nodeKey({ name, version: entry.version }));
      walk(entry.dependencies);
    }
  };
  walk(lock.dependencies);
  return keys;
}

export interface NpmTreeOptions {
  specs: TreeSpec[];
  /** Pasta do projeto: o package.json e o package-lock dela entram na resolução. */
  projectDir?: string;
  before: Date;
  runner: Runner;
  timeoutMs: number;
  registry?: string;
  /** `npm update`: as versões do lockfile não seguram a resolução. */
  upgrade?: boolean;
}

export interface ResolvedTree {
  nodes: TreeNode[];
  /** Chaves `nome@versão` que já estavam no lockfile do projeto. */
  previous: Set<string>;
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new ResolutionError(`${path}: ${(error as Error).message}`);
  }
}

/** Manifesto do projeto sem o que só faz sentido na pasta dele (scripts, workspaces, file:). */
function manifestFor(project: unknown, specs: TreeSpec[]): Obj {
  const manifest: Obj = { name: "vibe-dome-check", version: "0.0.0", private: true };
  if (isObj(project)) {
    for (const field of [...DEP_FIELDS, "overrides"] as const) {
      if (!isObj(project[field])) continue;
      const deps: Obj = {};
      for (const [name, range] of Object.entries(project[field] as Obj)) {
        if (typeof range === "string" && /^(file:|link:|workspace:|portal:)/.test(range)) continue;
        deps[name] = range;
      }
      manifest[field] = deps;
    }
  }
  const dependencies = isObj(manifest.dependencies) ? manifest.dependencies : {};
  for (const spec of specs) {
    for (const field of DEP_FIELDS) if (isObj(manifest[field])) delete manifest[field][spec.name];
    dependencies[spec.name] = spec.range ?? "latest";
  }
  manifest.dependencies = dependencies;
  return manifest;
}

export async function resolveNpmTree(options: NpmTreeOptions): Promise<ResolvedTree> {
  for (const spec of options.specs) {
    if (!validNpmSpec(spec)) throw new ResolutionError(`invalid request: ${spec.name}`);
  }
  const registry = options.registry ?? NPM_REGISTRY;
  const dir = await mkdtemp(join(tmpdir(), "vibe-dome-npm-"));
  try {
    let project: unknown = null;
    let previous = new Set<string>();
    if (options.projectDir) {
      const manifestPath = join(options.projectDir, "package.json");
      const lockPath = join(options.projectDir, "package-lock.json");
      if (existsSync(manifestPath)) project = await readJson(manifestPath);
      if (existsSync(lockPath)) {
        const lock = await readJson(lockPath);
        previous = npmLockKeys(lock);
        if (!options.upgrade) {
          await writeFile(join(dir, "package-lock.json"), JSON.stringify(lock));
        }
      }
    }
    await writeFile(join(dir, "package.json"), JSON.stringify(manifestFor(project, options.specs)));
    const args = [
      "install",
      "--package-lock-only",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--no-update-notifier",
      "--loglevel=error",
      `--before=${options.before.toISOString()}`,
      `--registry=${registry}`,
    ];
    const run = (extra: string[] = []) =>
      options.runner("npm", [...args, ...extra], { cwd: dir, timeoutMs: options.timeoutMs });
    let result = await run();
    // O npm 12 recusa como "remote" o tarball do próprio registry quando o pacote traz
    // dependências embutidas (visto no 12.2 com `@tailwindcss/oxide-wasm32-wasi`). Só
    // nesse caso repete liberando; o que vier de outra URL sai no lockfile como `url`, e
    // o core nega.
    if (result.code !== 0 && result.stderr.includes(`Refusing to fetch "${registry}`)) {
      result = await run(["--allow-remote=all"]);
    }
    if (result.code !== 0) throw new ResolutionError(`npm: ${errorTail(result)}`);
    const nodes = parseNpmLock(await readJson(join(dir, "package-lock.json")), registry);
    return { nodes, previous };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
