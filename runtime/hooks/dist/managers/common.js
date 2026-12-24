import { parseSpec, SpecError } from "../../../core/dist/index.js";
import { isDynamic } from "../shell/ast.js";
import { unreadable } from "../types.js";
export const nothing = () => ({ installs: [], denials: [] });
export const installing = (install) => ({
    installs: [install],
    denials: [],
});
export function emptyInstall(manager, cwd) {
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
export function readSpec(ecosystem, text) {
    if (isDynamic(text))
        throw unreadable("dynamic", text);
    try {
        return parseSpec(ecosystem, text);
    }
    catch (error) {
        if (error instanceof SpecError)
            throw unreadable("spec", text);
        throw error;
    }
}
const ARCHIVE = /\.(?:tgz|tar|tar\.gz|tar\.bz2|zip|whl)$/i;
/** Pasta do próprio usuário, e não um pacote: `.`, `./lib`, `.[dev]`, `C:\proj`. */
export function isLocalDir(text) {
    const path = text.replace(/\[[^\]]*\]$/, "").replace(/^file:/, "");
    if (ARCHIVE.test(path))
        return false;
    return /^(?:\.{1,2}(?:[/\\]|$)|[/\\~]|[A-Za-z]:[/\\])/.test(path);
}
/** Tudo que o comando lê do disco precisa de caminho e pasta conhecidos. */
export function requireKnownPaths(install) {
    const paths = [
        ...install.requirements,
        ...install.constraints,
        ...install.localProjects,
        ...install.scriptFiles,
    ];
    const dynamic = paths.find(isDynamic);
    if (dynamic !== undefined)
        throw unreadable("dynamic", dynamic);
    if (install.cwd === null && (install.project || paths.length > 0)) {
        throw unreadable("unknown_cwd", install.manager);
    }
}
//# sourceMappingURL=common.js.map