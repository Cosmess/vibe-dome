// uv e uvx. `uv run` instala antes de rodar: o projeto, os `--with` e as dependências
// que um script declara no próprio arquivo (PEP 723).
import { uvKey } from "../protected.js";
import { isDynamic } from "../shell/ast.js";
import { Denied, unreadable } from "../types.js";
import { emptyInstall, installing, nothing, requireKnownPaths, } from "./common.js";
import { asksHelp, flagOn, parseArgs, values, words, } from "./flags.js";
import { addPythonSpecs, sourceBuilds } from "./pip.js";
// `--help` de cada subcomando do uv 0.14. O mesmo nome muda de forma entre eles
// (`--editable`, `--script`, `--no-binary`), por isso há exceções por subcomando.
const BOOL = words(`dev raw lfs no-sync locked frozen active workspace no-workspace editable script
  no-install-project no-install-workspace no-install-local no-index upgrade no-sources reinstall
  compile-bytecode no-build-isolation no-build no-binary require-build-hashes
  no-require-build-hashes no-cache refresh managed-python no-managed-python no-python-downloads
  quiet verbose system-certs native-tls offline no-progress no-config help version all-extras no-dev
  only-dev no-default-groups all-groups no-editable inexact exact dry-run all-packages check
  check-exists module no-env-file isolated gui-script no-project no-deps require-hashes
  no-verify-hashes system break-system-packages no-break-system-packages strict user force
  allow-empty-requirements no-allow-empty-requirements all bare app lib package-app no-package
  no-readme no-pin-python no-description seed clear bump-dry short sdist wheel`);
const VALUE = words(`requirements constraints marker optional group bounds rev tag branch extra package
  no-install-package index default-index index-url extra-index-url find-links index-strategy
  keyring-provider upgrade-package upgrade-group resolution prerelease prerelease-package
  fork-strategy exclude-newer exclude-newer-package no-sources-package reinstall-package link-mode
  config-setting config-settings-package no-build-isolation-package no-build-package
  no-binary-package cache-dir refresh-package python color tls-ca-store allow-insecure-host
  directory project config-file output-format no-extra no-group only-group no-editable-package
  python-platform env-file with with-editable with-requirements from with-executables-from
  overrides excludes build-constraints cert target prefix only-binary python-version torch-backend
  bump out-dir`);
const SHORT = {
    r: "requirements",
    c: "constraints",
    b: "build-constraints",
    e: "editable",
    i: "index-url",
    f: "find-links",
    U: "upgrade",
    P: "upgrade-package",
    C: "config-setting",
    n: "no-cache",
    p: "python",
    q: "quiet",
    v: "verbose",
    h: "help",
    V: "version",
    w: "with",
    s: "script",
    t: "target",
    o: "out-dir",
};
function table(asValue = [], short = {}) {
    return {
        bool: new Set(BOOL.filter((f) => !asValue.includes(f))),
        value: new Set([...VALUE, ...asValue]),
        short: { ...SHORT, ...short },
    };
}
const PROJECT_FLAGS = table(["script"], { m: "marker" });
const RUN_FLAGS = table([], { m: "module" });
const PIP_FLAGS = table(["editable", "no-binary"]);
const TOOL_FLAGS = table();
const PIP_INSTALLS = new Set(["install", "sync", "compile"]);
const HARMLESS = new Set(words("auth init export tree format check audit python venv publish workspace cache self help"));
const PIP_HARMLESS = new Set(words("uninstall freeze list show tree check debug"));
const TOOL_HARMLESS = new Set(words("list audit uninstall update-shell dir"));
export function readUv(args, ctx) {
    const { subcommand, before, after } = split(args);
    if (subcommand === undefined)
        return nothing();
    if (isDynamic(subcommand))
        throw unreadable("dynamic", subcommand);
    if (HARMLESS.has(subcommand))
        return nothing();
    if (subcommand === "run")
        return run([...before, ...after], ctx);
    if (subcommand === "pip" || subcommand === "tool") {
        const inner = split(after);
        const rest = [...before, ...inner.before, ...inner.after];
        if (inner.subcommand === undefined)
            return nothing();
        return subcommand === "pip"
            ? pip(inner.subcommand, rest, ctx)
            : tool(inner.subcommand, rest, ctx);
    }
    if (!/^(?:add|sync|lock|remove|version|build)$/.test(subcommand)) {
        throw unreadable("unknown_subcommand", `uv ${subcommand}`);
    }
    const parsed = parseArgs([...before, ...after], PROJECT_FLAGS);
    if (asksHelp(parsed))
        return nothing();
    const out = base(parsed, ctx);
    const script = values(parsed, "script").at(-1);
    if (script !== undefined)
        out.scriptFiles.push(script);
    else
        out.project = true;
    if (subcommand === "add")
        addPythonSpecs(out, parsed.positionals);
    if (subcommand === "build")
        out.localProjects.push(parsed.positionals[0] ?? ".");
    if (subcommand === "version")
        out.implicit = true;
    requireKnownPaths(out);
    return installing(out);
}
export function readUvx(args, ctx) {
    return tool("run", args, ctx);
}
function split(args) {
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (!arg.startsWith("-")) {
            return { subcommand: arg, before: args.slice(0, i), after: args.slice(i + 1) };
        }
        const name = arg.startsWith("--")
            ? arg.slice(2)
            : SHORT[arg[1] ?? ""];
        if (!arg.includes("=") && name !== undefined && VALUE.includes(name))
            i++;
    }
    return { subcommand: undefined, before: args, after: [] };
}
function base(parsed, ctx) {
    for (const flag of parsed.flags) {
        // Aceitar sdist é decisão do core; `--no-build` reforça a proteção.
        if (/^(?:no-binary|only-binary|no-build)/.test(flag.name) || flag.name === "no-config")
            continue;
        const protection = uvKey(flag.name);
        if (protection)
            throw new Denied("SELF_PROTECTION", protection, `--${flag.name}`);
        if (/^prerelease/.test(flag.name))
            throw unreadable("unknown_flag", `--${flag.name}`);
    }
    const dir = values(parsed, "directory", "project").at(-1);
    if (dir !== undefined && isDynamic(dir))
        throw unreadable("dynamic", dir);
    const out = emptyInstall("uv", dir === undefined ? ctx.cwd : ctx.resolveDir(ctx.cwd, dir));
    out.requirements = values(parsed, "requirements", "with-requirements");
    out.constraints = values(parsed, "constraints", "build-constraints", "overrides");
    out.scriptsEnabled = sourceBuilds(parsed);
    out.upgrade =
        flagOn(parsed, "upgrade") === true ||
            values(parsed, "upgrade-package", "upgrade-group").length > 0;
    addPythonSpecs(out, values(parsed, "with", "with-executables-from").flatMap(splitWith).map(toolSpec));
    out.localProjects.push(...values(parsed, "with-editable", "editable"));
    return out;
}
function run(args, ctx) {
    const parsed = parseArgs(args, RUN_FLAGS, { stopAtPositional: true });
    if (asksHelp(parsed))
        return nothing();
    const out = base(parsed, ctx);
    const [target, ...rest] = parsed.positionals;
    const isModule = flagOn(parsed, "module") === true;
    if (target !== undefined && /^https?:\/\//.test(target))
        throw unreadable("remote_script", target);
    const script = target !== undefined && !isModule && (flagOn(parsed, "script") || /\.pyw?$/.test(target));
    if (script)
        out.scriptFiles.push(target);
    const noProject = flagOn(parsed, "no-project") || flagOn(parsed, "no-sync");
    if (!noProject) {
        out.project = true;
        out.implicit = true;
    }
    // Sem saber a pasta, `uv run pytest` ainda pode ser o projeto do agente: a checagem do
    // projeto é que precisa do caminho.
    requireKnownPaths(out);
    const asks = out.project ||
        out.packages.length + out.requirements.length + out.localProjects.length > 0 ||
        out.scriptFiles.length > 0;
    const reading = asks ? installing(out) : nothing();
    if (target !== undefined && !script) {
        reading.run = isModule ? ["python", "-m", target, ...rest] : [target, ...rest];
    }
    return reading;
}
function pip(subcommand, args, ctx) {
    if (PIP_HARMLESS.has(subcommand))
        return nothing();
    if (isDynamic(subcommand))
        throw unreadable("dynamic", subcommand);
    if (!PIP_INSTALLS.has(subcommand)) {
        throw unreadable("unknown_subcommand", `uv pip ${subcommand}`);
    }
    const parsed = parseArgs(args, PIP_FLAGS);
    if (values(parsed, "group").length > 0)
        throw unreadable("unknown_flag", "--group");
    if (asksHelp(parsed))
        return nothing();
    const out = base(parsed, ctx);
    if (subcommand === "install")
        addPythonSpecs(out, parsed.positionals);
    else
        out.requirements.push(...parsed.positionals);
    requireKnownPaths(out);
    return installing(out);
}
function tool(subcommand, args, ctx) {
    if (TOOL_HARMLESS.has(subcommand))
        return nothing();
    if (isDynamic(subcommand))
        throw unreadable("dynamic", subcommand);
    if (!/^(?:run|install|upgrade)$/.test(subcommand)) {
        throw unreadable("unknown_subcommand", `uv tool ${subcommand}`);
    }
    const isRun = subcommand === "run";
    const parsed = parseArgs(args, TOOL_FLAGS, { stopAtPositional: isRun });
    const from = values(parsed, "from").at(-1);
    const [first, ...rest] = parsed.positionals;
    const names = from !== undefined ? [from] : isRun ? (first ? [first] : []) : parsed.positionals;
    if (names.length === 0)
        return nothing();
    if (asksHelp(parsed))
        return nothing();
    const out = base(parsed, ctx);
    out.action = isRun ? "exec" : "install";
    addPythonSpecs(out, names.map(toolSpec));
    requireKnownPaths(out);
    const reading = installing(out);
    if (isRun && first !== undefined) {
        reading.run = [first.replace(/(?:@|\[|[=<>~!]).*$/, ""), ...rest];
    }
    return reading;
}
/** `ruff@0.5.0` → `ruff==0.5.0`; `ruff@latest` → `ruff`. */
export function toolSpec(text) {
    const m = /^([A-Za-z0-9][\w.-]*(?:\[[^\]]*\])?)@([\w.+!-]+)$/.exec(text);
    if (!m)
        return text;
    return m[2] === "latest" ? m[1] : `${m[1]}==${m[2]}`;
}
/** `--with a,b` são dois pacotes; em `a>=1,<2` a vírgula é da faixa de versões. */
function splitWith(text) {
    return text.split(/,(?=\s*[A-Za-z])/).map((s) => s.trim());
}
//# sourceMappingURL=uv.js.map