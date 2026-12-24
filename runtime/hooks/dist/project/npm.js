// O que um `npm install` leria do projeto.
import { existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { npmLockKeys, parseNpmLock } from "../../../core/dist/index.js";
import { readSpec } from "../managers/common.js";
import { unreadable } from "../types.js";
import { expandMembers, findUp, readText } from "./files.js";
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
export function readJson(path) {
    const text = readText(path);
    if (text === undefined)
        return undefined;
    try {
        const value = JSON.parse(text.replace(/^\uFEFF/, ""));
        if (isObj(value))
            return value;
    }
    catch {
        // Cai na negação abaixo.
    }
    throw unreadable("spec", path);
}
/** Dependências declaradas num package.json. Pasta local e workspace não são pacote. */
export function manifestDeps(manifest, dev = true) {
    const fields = ["dependencies", "optionalDependencies", "peerDependencies"];
    if (dev)
        fields.push("devDependencies");
    const requests = [];
    for (const field of fields) {
        const deps = manifest[field];
        if (!isObj(deps))
            continue;
        for (const [name, range] of Object.entries(deps)) {
            if (typeof range !== "string")
                throw unreadable("spec", name);
            if (/^(?:file:|link:|workspace:|portal:|\.{0,2}\/)/.test(range))
                continue;
            requests.push(readSpec("npm", range.trim() === "" ? name : `${name}@${range}`));
        }
    }
    return requests;
}
const workspaces = (manifest) => {
    const field = manifest?.workspaces;
    const list = isObj(field) ? field.packages : field;
    return Array.isArray(list) ? list.filter((w) => typeof w === "string") : [];
};
/** Raiz do projeto como o npm acha: a pasta com package.json, ou a do workspace dela. */
export function readNpmProject(cwd) {
    const own = findUp(cwd, "package.json", "node_modules");
    if (own === undefined || !existsSync(join(own, "package.json")))
        return undefined;
    let dir = own;
    for (let at = dirname(own);; at = dirname(at)) {
        const up = findUp(at, "package.json");
        if (up === undefined)
            break;
        const members = expandMembers(up, workspaces(readJson(join(up, "package.json"))), "package.json");
        if (members.some((m) => relative(m, own) === "")) {
            dir = up;
            break;
        }
        if (dirname(up) === up)
            break;
        at = up;
    }
    const manifest = readJson(join(dir, "package.json"));
    const declared = manifestDeps(manifest);
    for (const member of expandMembers(dir, workspaces(manifest), "package.json")) {
        declared.push(...manifestDeps(readJson(join(member, "package.json")) ?? {}));
    }
    const lock = readJson(join(dir, "npm-shrinkwrap.json")) ?? readJson(join(dir, "package-lock.json"));
    // Lockfile da versão 1 não tem `packages`: dele só saem nomes e versões.
    const locked = isObj(lock?.packages)
        ? parseNpmLock(lock)
        : [...npmLockKeys(lock)].map((key) => {
            const at = key.lastIndexOf("@");
            const name = key.slice(0, at);
            return {
                ecosystem: "npm",
                name,
                version: key.slice(at + 1),
                source: "registry",
                path: [name],
                hasInstallScript: false,
            };
        });
    const names = new Set(locked.map((n) => n.name));
    if (isObj(lock?.packages)) {
        // Os workspaces aparecem no lockfile como link; não são pacote do registry.
        for (const key of Object.keys(lock.packages)) {
            const name = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(key)?.[1];
            if (name)
                names.add(name);
        }
    }
    return { dir, declared, locked, lockedNames: names };
}
/** `npx tsc` com o typescript já instalado no projeto roda o binário local. */
export function hasLocalBin(cwd, name) {
    if (cwd === null || !/^[\w.-]+$/.test(name))
        return false;
    const bin = join("node_modules", ".bin", name);
    return findUp(cwd, bin, `${bin}.cmd`) !== undefined;
}
//# sourceMappingURL=npm.js.map