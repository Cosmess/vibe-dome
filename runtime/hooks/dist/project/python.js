// O que pip e uv leriam do projeto: requisitos, pyproject.toml, uv.lock e scripts PEP 723.
import { dirname, join, resolve } from "node:path";
import { canonicalName, parseUvLock } from "../../../core/dist/index.js";
import { t } from "../language.js";
import { isLocalDir, readSpec } from "../managers/common.js";
import { Denied, unreadable } from "../types.js";
import { expandMembers, findUp, readText } from "./files.js";
import { get, isTable, parseToml, strings, TomlError } from "./toml.js";
const privateIndex = (detail) => new Denied("PRIVATE_REGISTRY", "private_registry", detail);
export function readToml(path) {
    const text = readText(path);
    if (text === undefined)
        return undefined;
    try {
        return parseToml(text);
    }
    catch (error) {
        if (error instanceof TomlError)
            throw unreadable("spec", `${path}: ${error.message}`);
        throw error;
    }
}
/** Requisitos de um arquivo `-r` ou `-c`, seguindo os que ele inclui. */
export function readRequirements(path, out, kind = "packages", seen = new Set()) {
    if (seen.has(path))
        return;
    seen.add(path);
    if (/^https?:/.test(path))
        throw unreadable("remote_script", path);
    if (/pyproject\.toml$/.test(path)) {
        readPythonProject(dirname(path), [], out);
        return;
    }
    const text = readText(path);
    if (text === undefined)
        throw unreadable("spec", t(`${path} não existe`, `${path} does not exist`));
    const lines = text
        .replace(/^\uFEFF/, "")
        .replace(/\\\r?\n/g, " ")
        .split(/\r?\n/);
    for (const raw of lines) {
        const line = raw.replace(/(?:^|\s)#.*$/, "").trim();
        if (line === "")
            continue;
        const option = /^(-[a-zA-Z]|--[a-z-]+)(?:[\s=]+|(?=\S))(.*)$/.exec(line);
        if (option) {
            const [, flag = "", value = ""] = option;
            const target = resolve(dirname(path), value);
            if (flag === "-r" || flag === "--requirement")
                readRequirements(target, out, kind, seen);
            else if (flag === "-c" || flag === "--constraint") {
                readRequirements(target, out, "constraints", seen);
            }
            else if (flag === "-e" || flag === "--editable")
                local(value, dirname(path), out);
            else if (/^(?:-i|-f|--index-url|--extra-index-url|--find-links|--trusted-host)$/.test(flag)) {
                throw privateIndex(`${path}: ${flag}`);
            }
            else if (!/^--(?:only-binary|prefer-binary|require-hashes|no-index)$/.test(flag)) {
                throw unreadable("unknown_flag", `${path}: ${flag}`);
            }
            continue;
        }
        // `--hash=...` no fim da linha só aperta a verificação do pip.
        const spec = line.replace(/\s+--[\s\S]*$/, "");
        if (isLocalDir(spec))
            local(spec, dirname(path), out);
        else
            out[kind].push(readSpec("pypi", spec));
    }
}
function local(spec, base, out) {
    if (!isLocalDir(spec)) {
        out.packages.push(readSpec("pypi", spec));
        return;
    }
    readLocalProject(resolve(base, "."), spec, out);
}
/** `-e .[dev]`: as dependências do projeto local, com os extras pedidos. */
export function readLocalProject(base, spec, out) {
    const m = /^(?:file:(?:\/\/)?)?(.*?)(?:\[([^\]]*)\])?$/.exec(spec);
    const extras = (m?.[2] ?? "").split(",").map((e) => e.trim());
    const dir = resolve(base, m?.[1] ?? spec);
    if (readText(join(dir, "pyproject.toml")) === undefined) {
        throw unreadable("spec", t(`${dir} não tem pyproject.toml`, `${dir} has no pyproject.toml`));
    }
    readPythonProject(dir, extras, out);
}
const requirementList = (doc, ...path) => strings(get(doc, ...path));
/** Dependências do pyproject.toml. `extras` null: todos os extras e grupos (uv). */
export function readPythonProject(dir, extras, out) {
    const doc = readToml(join(dir, "pyproject.toml"));
    if (!doc)
        return Object.create(null);
    const specs = [
        ...requirementList(doc, "project", "dependencies"),
        ...requirementList(doc, "build-system", "requires"),
    ];
    const optional = get(doc, "project", "optional-dependencies");
    if (isTable(optional)) {
        for (const [name, list] of Object.entries(optional)) {
            const wanted = extras?.some((e) => canonicalName("pypi", e) === canonicalName("pypi", name));
            if (extras === null || wanted)
                specs.push(...strings(list));
        }
    }
    if (extras === null) {
        specs.push(...requirementList(doc, "tool", "uv", "dev-dependencies"));
        const groups = get(doc, "dependency-groups");
        if (isTable(groups))
            for (const list of Object.values(groups))
                specs.push(...strings(list));
    }
    const dynamic = requirementList(doc, "project", "dynamic");
    if (dynamic.includes("dependencies")) {
        const file = get(doc, "tool", "setuptools", "dynamic", "dependencies", "file");
        const files = typeof file === "string" ? [file] : strings(file);
        if (files.length === 0)
            throw unreadable("spec", `${dir}: dynamic dependencies`);
        for (const f of files)
            readRequirements(join(dir, f), out);
    }
    const self = get(doc, "project", "name");
    const sources = get(doc, "tool", "uv", "sources");
    for (const spec of specs) {
        const request = readSpec("pypi", spec);
        const name = canonicalName("pypi", request.name);
        // `meu-projeto[dev]` dentro dos próprios extras.
        if (typeof self === "string" && canonicalName("pypi", self) === name)
            continue;
        out.packages.push(applySource(request, sources, name));
    }
    return doc;
}
/** `[tool.uv.sources]` troca a origem de um pacote: git, URL, índice ou pasta. */
function applySource(request, sources, name) {
    if (!isTable(sources))
        return request;
    const key = Object.keys(sources).find((k) => canonicalName("pypi", k) === name);
    const source = key === undefined ? undefined : sources[key];
    const list = (Array.isArray(source) ? source : [source]).filter(isTable);
    for (const entry of list) {
        if ("index" in entry)
            throw privateIndex(`tool.uv.sources: ${request.name}`);
        if ("git" in entry)
            return { ...request, source: "git" };
        if ("url" in entry)
            return { ...request, source: "url" };
        if ("path" in entry || "workspace" in entry)
            return { ...request, source: "file" };
    }
    return request;
}
export function readUvProject(cwd) {
    const own = findUp(cwd, "pyproject.toml");
    if (own === undefined)
        return undefined;
    let dir = own;
    for (let at = dirname(own); at !== dirname(at); at = dirname(at)) {
        const up = findUp(at, "pyproject.toml");
        if (up === undefined)
            break;
        if (uvMembers(up).includes(own)) {
            dir = up;
            break;
        }
        at = up;
        if (at === dirname(at))
            break;
    }
    const out = { packages: [], constraints: [] };
    for (const member of new Set([dir, ...uvMembers(dir)]))
        readPythonProject(member, null, out);
    const lock = readText(join(dir, "uv.lock")) ?? "";
    // O próprio projeto e as pastas locais ficam fora; o uv.lock não os traz do registry.
    const declared = out.packages.filter((p) => p.source !== "file");
    const names = out.packages
        .filter((p) => p.source === "file")
        .map((p) => canonicalName("pypi", p.name));
    return { dir, declared, locked: parseUvLock(lock), own: new Set(names) };
}
function uvMembers(dir) {
    const doc = readToml(join(dir, "pyproject.toml"));
    const patterns = doc ? strings(get(doc, "tool", "uv", "workspace", "members")) : [];
    return expandMembers(dir, patterns, "pyproject.toml");
}
/** Dependências que um script declara nele mesmo (PEP 723), ou undefined se não declara. */
export function readScriptDeps(path) {
    const text = readText(path);
    if (text === undefined)
        return undefined;
    const block = /^# \/\/\/ script[ \t]*\r?\n((?:#(?: .*)?\r?\n)*?)# \/\/\/[ \t]*\r?$/m.exec(text);
    if (!block) {
        if (/^#\s*\/\/\/\s*script/m.test(text))
            throw unreadable("spec", `${path}: script block`);
        return undefined;
    }
    let doc;
    try {
        doc = parseToml((block[1] ?? "").replace(/^# ?/gm, ""));
    }
    catch (error) {
        if (error instanceof TomlError)
            throw unreadable("spec", `${path}: ${error.message}`);
        throw error;
    }
    if (uvIndexes(doc, "tool", "uv").length > 0)
        throw privateIndex(path);
    const sources = get(doc, "tool", "uv", "sources");
    return requirementList(doc, "dependencies").map((spec) => {
        const request = readSpec("pypi", spec);
        return applySource(request, sources, canonicalName("pypi", request.name));
    });
}
/** Chaves de índice configuradas numa tabela do uv (pyproject.toml ou uv.toml). */
export function uvIndexes(doc, ...path) {
    const table = path.length === 0 ? doc : get(doc, ...path);
    if (!isTable(table))
        return [];
    const keys = ["index", "index-url", "default-index", "extra-index-url", "find-links"];
    const pip = table.pip;
    return [
        ...keys.filter((k) => k in table),
        ...(isTable(pip) ? keys.filter((k) => k in pip).map((k) => `pip.${k}`) : []),
    ];
}
//# sourceMappingURL=python.js.map