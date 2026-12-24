// Árvore do npm: `npm install --package-lock-only --ignore-scripts --before` numa pasta
// temporária (SPEC, "Árvore npm"). O npm só lê packuments; não baixa tarball nem
// executa script. Conferido no npm 12.2: com cache vazio, nenhum .tgz entra no cache.
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { errorTail, ResolutionError } from "../process.js";
import { nodeKey } from "./types.js";
export const NPM_REGISTRY = "https://registry.npmjs.org/";
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const DEP_FIELDS = [
    "dependencies",
    "optionalDependencies",
    "peerDependencies",
    "devDependencies",
];
/** Nome válido no npm (com ou sem escopo). */
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/i;
/** Faixa, versão ou tag; sem `:` nem `/`, que abririam git, arquivo ou alias. */
const NPM_RANGE = /^[\w\s.*^~<>=|+-]*$/;
export function validNpmSpec(spec) {
    return NPM_NAME.test(spec.name) && (spec.range === undefined || NPM_RANGE.test(spec.range));
}
/** O endereço do registry é o deste nome e versão? Um lockfile adulterado aponta para outro. */
function ownTarball(resolved, base, name, version) {
    const path = resolved
        .slice(base.length)
        .replace(/[?#].*$/, "")
        .replace(/%2f/i, "/");
    return path.toLowerCase() === `${name}/-/${name.split("/").at(-1)}-${version}.tgz`.toLowerCase();
}
function sourceOf(entry, name, registry) {
    if (entry.link === true)
        return "file";
    const resolved = typeof entry.resolved === "string" ? entry.resolved : null;
    if (resolved === null)
        return "registry"; // empacotado no pai (inBundle) ou sem rede
    const base = [registry, NPM_REGISTRY].find((r) => resolved.startsWith(r));
    if (base !== undefined) {
        return ownTarball(resolved, base, name, entry.version) ? "registry" : "url";
    }
    if (/^(git\+|git:|github:|gitlab:|bitbucket:)/.test(resolved))
        return "git";
    if (resolved.startsWith("file:"))
        return "file";
    return "url";
}
function nameAt(location, entry) {
    if (typeof entry.name === "string")
        return entry.name;
    const index = location.lastIndexOf("node_modules/");
    return index === -1 ? location : location.slice(index + "node_modules/".length);
}
/** Onde o Node encontraria `dep` a partir de `location` (sobe pelos node_modules). */
function locate(packages, location, dep) {
    let base = location;
    for (;;) {
        const candidate = base === "" ? `node_modules/${dep}` : `${base}/node_modules/${dep}`;
        if (isObj(packages[candidate]))
            return candidate;
        if (base === "")
            return null;
        const index = base.lastIndexOf("/node_modules/");
        base = index === -1 ? "" : base.slice(0, index);
    }
}
/**
 * Lê `packages` do package-lock (versões 2 e 3). Cada nó recebe o caminho mais curto a
 * partir da raiz. Pastas do próprio projeto (workspaces, `link`) não viram nó.
 */
export function parseNpmLock(lock, registry = NPM_REGISTRY) {
    if (!isObj(lock) || !isObj(lock.packages)) {
        throw new ResolutionError("package-lock without `packages` (version 1 is not supported)");
    }
    const packages = lock.packages;
    const paths = new Map([["", []]]);
    const queue = [""];
    while (queue.length > 0) {
        const location = queue.shift();
        const entry = packages[location];
        if (!isObj(entry))
            continue;
        // Link aponta para a pasta real (workspace); as dependências estão lá.
        const real = entry.link === true && typeof entry.resolved === "string" ? entry.resolved : location;
        const realEntry = isObj(packages[real]) ? packages[real] : entry;
        const fields = location === "" || real !== location ? DEP_FIELDS : DEP_FIELDS.slice(0, 3);
        for (const field of fields) {
            const deps = realEntry[field];
            if (!isObj(deps))
                continue;
            for (const dep of Object.keys(deps)) {
                const child = locate(packages, real, dep);
                if (child === null || paths.has(child))
                    continue;
                const parentPath = paths.get(location) ?? [];
                const childEntry = packages[child];
                const isLink = childEntry.link === true;
                paths.set(child, isLink ? parentPath : [...parentPath, nameAt(child, childEntry)]);
                queue.push(child);
            }
        }
    }
    const nodes = [];
    for (const [location, entry] of Object.entries(packages)) {
        if (location === "" || !isObj(entry) || entry.link === true)
            continue;
        if (!location.includes("node_modules/"))
            continue; // pasta de workspace
        const version = typeof entry.version === "string" ? entry.version : null;
        if (version === null)
            continue;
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
export function npmLockKeys(lock) {
    const keys = new Set();
    if (!isObj(lock))
        return keys;
    if (isObj(lock.packages)) {
        for (const [location, entry] of Object.entries(lock.packages)) {
            if (location === "" || !isObj(entry) || typeof entry.version !== "string")
                continue;
            keys.add(nodeKey({ name: nameAt(location, entry), version: entry.version }));
        }
        return keys;
    }
    const walk = (deps) => {
        if (!isObj(deps))
            return;
        for (const [name, entry] of Object.entries(deps)) {
            if (!isObj(entry))
                continue;
            if (typeof entry.version === "string")
                keys.add(nodeKey({ name, version: entry.version }));
            walk(entry.dependencies);
        }
    };
    walk(lock.dependencies);
    return keys;
}
async function readJson(path) {
    try {
        return JSON.parse(await readFile(path, "utf8"));
    }
    catch (error) {
        throw new ResolutionError(`${path}: ${error.message}`);
    }
}
/** Manifesto do projeto sem o que só faz sentido na pasta dele (scripts, workspaces, file:). */
function manifestFor(project, specs) {
    const manifest = { name: "vibe-dome-check", version: "0.0.0", private: true };
    if (isObj(project)) {
        for (const field of [...DEP_FIELDS, "overrides"]) {
            if (!isObj(project[field]))
                continue;
            const deps = {};
            for (const [name, range] of Object.entries(project[field])) {
                if (typeof range === "string" && /^(file:|link:|workspace:|portal:)/.test(range))
                    continue;
                deps[name] = range;
            }
            manifest[field] = deps;
        }
    }
    const dependencies = isObj(manifest.dependencies) ? manifest.dependencies : {};
    for (const spec of specs) {
        for (const field of DEP_FIELDS)
            if (isObj(manifest[field]))
                delete manifest[field][spec.name];
        dependencies[spec.name] = spec.range ?? "latest";
    }
    manifest.dependencies = dependencies;
    return manifest;
}
export async function resolveNpmTree(options) {
    for (const spec of options.specs) {
        if (!validNpmSpec(spec))
            throw new ResolutionError(`invalid request: ${spec.name}`);
    }
    const registry = options.registry ?? NPM_REGISTRY;
    const dir = await mkdtemp(join(tmpdir(), "vibe-dome-npm-"));
    try {
        let project = null;
        let previous = new Set();
        if (options.projectDir) {
            const manifestPath = join(options.projectDir, "package.json");
            const lockPath = join(options.projectDir, "package-lock.json");
            if (existsSync(manifestPath))
                project = await readJson(manifestPath);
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
        const run = (extra = []) => options.runner("npm", [...args, ...extra], { cwd: dir, timeoutMs: options.timeoutMs });
        let result = await run();
        // O npm 12 recusa como "remote" o tarball do próprio registry quando o pacote traz
        // dependências embutidas (visto no 12.2 com `@tailwindcss/oxide-wasm32-wasi`). Só
        // nesse caso repete liberando; o que vier de outra URL sai no lockfile como `url`, e
        // o core nega.
        if (result.code !== 0 && result.stderr.includes(`Refusing to fetch "${registry}`)) {
            result = await run(["--allow-remote=all"]);
        }
        if (result.code !== 0)
            throw new ResolutionError(`npm: ${errorTail(result)}`);
        const nodes = parseNpmLock(await readJson(join(dir, "package-lock.json")), registry);
        return { nodes, previous };
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
}
//# sourceMappingURL=npm.js.map