// Registry privado (ADR-0018): se a configuração do usuário ou do projeto manda buscar
// pacotes em outro lugar, o que o core conferiu não é o que seria instalado.
import { join } from "node:path";
import { NPM_REGISTRY } from "../../../core/dist/index.js";
import { t } from "../language.js";
import { Denied } from "../types.js";
import { readText } from "./files.js";
import { readToml, uvIndexes } from "./python.js";
const denied = (detail) => new Denied("PRIVATE_REGISTRY", "private_registry", detail);
const deniedIn = (name, file) => denied(t(`${name} em ${file}`, `${name} in ${file}`));
const slash = (url) => `${url
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\/+$/, "")}/`;
const isNpm = (url) => slash(url).replace(/^http:/, "https:") === NPM_REGISTRY;
const isPypi = (url) => /^https:\/\/pypi\.org\/simple\/$/.test(slash(url));
const envOf = (env, name) => {
    const key = Object.keys(env).find((k) => k.toLowerCase() === name);
    const value = key === undefined ? undefined : env[key];
    return value === "" ? undefined : value;
};
/** `scopes`: escopos dos pacotes que a instalação traria (`@empresa`). */
export function checkNpmRegistry(dir, scopes, ctx) {
    const { env, home } = ctx;
    const check = (name, url, from) => {
        if (isNpm(url))
            return;
        const scope = /^(@[^:]+):registry$/.exec(name)?.[1];
        if (name === "registry" || (scope !== undefined && scopes.has(scope.toLowerCase()))) {
            throw deniedIn(name, from);
        }
    };
    for (const [key, value] of Object.entries(env)) {
        const name = /^npm_config_(.*)$/i.exec(key)?.[1]?.toLowerCase();
        if (name !== undefined && value)
            check(name, value, key);
    }
    const user = envOf(env, "npm_config_userconfig") ?? join(home, ".npmrc");
    for (const file of dir === null ? [user] : [join(dir, ".npmrc"), user]) {
        for (const line of (readText(file) ?? "").split(/\r?\n/)) {
            const m = /^\s*([^#;=\s]+)\s*=\s*(.+?)\s*$/.exec(line);
            if (m?.[1] && m[2])
                check(m[1].toLowerCase(), m[2], file);
        }
    }
}
const PIP_KEYS = /^\s*(index[-_]url|extra[-_]index[-_]url|find[-_]links|no[-_]index)\s*[=:]\s*(.*)$/i;
export function checkPipIndex(cwd, ctx) {
    const { env, home, platform } = ctx;
    for (const name of ["pip_index_url", "pip_extra_index_url", "pip_find_links"]) {
        const value = envOf(env, name);
        if (value !== undefined && !(name === "pip_index_url" && isPypi(value)))
            throw denied(name);
    }
    const appData = envOf(env, "appdata");
    const venv = envOf(env, "virtual_env");
    const file = platform === "win32" ? "pip.ini" : "pip.conf";
    const files = [
        envOf(env, "pip_config_file"),
        join(home, ".pip", "pip.conf"),
        join(home, ".config", "pip", "pip.conf"),
        join(home, "Library", "Application Support", "pip", "pip.conf"),
        platform === "win32" ? undefined : "/etc/pip.conf",
        appData && join(appData, "pip", "pip.ini"),
        venv && join(venv, file),
        cwd && join(cwd, ".venv", file),
        cwd && join(cwd, "venv", file),
    ];
    for (const path of files) {
        if (!path)
            continue;
        for (const line of (readText(path) ?? "").split(/\r?\n/)) {
            const m = PIP_KEYS.exec(line);
            if (!m?.[1])
                continue;
            if (/^index/i.test(m[1]) && isPypi(m[2] ?? ""))
                continue;
            throw deniedIn(m[1], path);
        }
    }
}
export function checkUvIndex(dir, ctx) {
    const { env, home } = ctx;
    const variables = ["uv_index", "uv_default_index", "uv_index_url", "uv_extra_index_url"];
    for (const name of [...variables, "uv_find_links"]) {
        const value = envOf(env, name);
        const main = name === "uv_default_index" || name === "uv_index_url";
        if (value !== undefined && !(main && isPypi(value)))
            throw denied(name);
    }
    const appData = envOf(env, "appdata");
    const files = [
        envOf(env, "uv_config_file"),
        join(envOf(env, "xdg_config_home") ?? join(home, ".config"), "uv", "uv.toml"),
        appData && join(appData, "uv", "uv.toml"),
        dir && join(dir, "uv.toml"),
    ];
    const report = (path, keys) => {
        if (keys.length > 0)
            throw deniedIn(String(keys[0]), path);
    };
    for (const path of files) {
        const doc = path ? readToml(path) : undefined;
        if (path && doc)
            report(path, uvIndexes(doc));
    }
    if (dir === null)
        return;
    const path = join(dir, "pyproject.toml");
    const doc = readToml(path);
    if (doc)
        report(path, uvIndexes(doc, "tool", "uv"));
}
//# sourceMappingURL=registries.js.map