// pip, em todas as formas de chamar: `pip`, `pip3.12`, `python -m pip`, `uv pip`.
import { pipKey } from "../protected.js";
import { isDynamic } from "../shell/ast.js";
import { Denied, unreadable } from "../types.js";
import { emptyInstall, installing, isLocalDir, nothing, readSpec, requireKnownPaths, } from "./common.js";
import { asksHelp, flagOn, parseArgs, values, words, } from "./flags.js";
// `pip install --help` do pip 26.2.
const PIP_FLAGS = {
    bool: new Set(words(`no-deps dry-run user upgrade force-reinstall ignore-installed ignore-requires-python
      no-build-isolation check-build-dependencies break-system-packages compile no-compile
      no-warn-script-location no-warn-conflicts require-hashes no-require-hashes no-clean pre
      prefer-binary no-index help debug isolated require-virtualenv verbose version quiet
      no-input no-proxy-env no-cache-dir disable-pip-version-check no-color use-pep517
      no-python-version-warning`)),
    value: new Set(words(`requirement constraint build-constraint requirements-from-script only-deps editable
      target platform python-version implementation abi root prefix src upgrade-strategy
      config-settings progress-bar root-user-action report group all-releases only-final
      no-binary only-binary index-url pypi-url extra-index-url refresh-package find-links
      uploaded-prior-to python log keyring-provider proxy retries timeout exists-action
      trusted-host cert client-cert cache-dir use-feature use-deprecated resume-retries
      dest wheel-dir global-option`)),
    short: {
        r: "requirement",
        c: "constraint",
        e: "editable",
        t: "target",
        U: "upgrade",
        I: "ignore-installed",
        C: "config-settings",
        i: "index-url",
        f: "find-links",
        h: "help",
        v: "verbose",
        V: "version",
        q: "quiet",
        d: "dest",
        w: "wheel-dir",
    },
};
const INSTALLS = new Set(["install", "download", "wheel", "lock"]);
const HARMLESS = new Set(words("uninstall freeze inspect list show check search cache index hash completion debug help"));
export function readPip(args, ctx) {
    const at = subcommandIndex(args);
    if (at === -1)
        return nothing();
    const subcommand = args[at];
    if (isDynamic(subcommand))
        throw unreadable("dynamic", subcommand);
    if (HARMLESS.has(subcommand))
        return nothing();
    const rest = [...args.slice(0, at), ...args.slice(at + 1)];
    if (subcommand === "config")
        return config(rest);
    if (!INSTALLS.has(subcommand))
        throw unreadable("unknown_subcommand", `pip ${subcommand}`);
    const parsed = parseArgs(rest, PIP_FLAGS);
    if (asksHelp(parsed))
        return nothing();
    guard(parsed);
    // Pré-lançamentos não passam pelo corte de versões que o check aplica.
    for (const name of ["pre", "all-releases", "group", "only-deps", "requirements-from-script"]) {
        if (parsed.flags.some((f) => f.name === name))
            throw unreadable("unknown_flag", `--${name}`);
    }
    const out = emptyInstall("pip", ctx.cwd);
    out.requirements = values(parsed, "requirement");
    out.constraints = values(parsed, "constraint", "build-constraint");
    out.scriptsEnabled = sourceBuilds(parsed);
    // `-e` só aceita pasta ou URL: `-e lib` é a pasta `lib`, não o pacote.
    for (const spec of values(parsed, "editable")) {
        if (/^\w+(?:\+\w+)?:\/\/|@/.test(spec))
            addPythonSpecs(out, [spec]);
        else
            out.localProjects.push(spec);
    }
    addPythonSpecs(out, parsed.positionals);
    requireKnownPaths(out);
    const empty = out.packages.length + out.requirements.length + out.localProjects.length === 0;
    return empty ? nothing() : installing(out);
}
/** Pacotes e pastas locais misturados na mesma linha: `pip install -e . requests`. */
export function addPythonSpecs(out, specs) {
    for (const spec of specs) {
        if (isLocalDir(spec) || /^[\w.-]+[/\\][^:@]*$/.test(spec))
            out.localProjects.push(spec);
        else
            out.packages.push(readSpec("pypi", spec));
    }
}
/** `--no-binary` ou `--only-binary :none:`: aceita sdist, que executa código ao instalar. */
export function sourceBuilds(parsed) {
    return (values(parsed, "no-binary", "no-binary-package").some((v) => v !== ":none:") ||
        flagOn(parsed, "no-binary") === true ||
        values(parsed, "only-binary").some((v) => v !== ":all:"));
}
function guard(parsed) {
    for (const flag of parsed.flags) {
        // Aceitar sdist é decisão do core (INSTALL_SCRIPT), não autoproteção.
        if (flag.name === "no-binary" || flag.name === "only-binary")
            continue;
        const protection = pipKey(flag.name);
        if (protection)
            throw new Denied("SELF_PROTECTION", protection, `--${flag.name}`);
    }
}
function subcommandIndex(args) {
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (!arg.startsWith("-"))
            return i;
        if (!arg.includes("=") && PIP_FLAGS.value.has(arg.slice(2)))
            i++;
    }
    return -1;
}
function config(args) {
    const [action, ...rest] = args.filter((a) => !a.startsWith("-"));
    if (action === undefined || !/^(?:set|unset|edit)$/.test(action))
        return nothing();
    const protection = action === "edit" || rest.some(isDynamic) ? "protection" : pipKey(rest[0] ?? "");
    if (protection) {
        throw new Denied("SELF_PROTECTION", protection, `pip config ${action} ${rest[0] ?? ""}`.trim());
    }
    return nothing();
}
//# sourceMappingURL=pip.js.map