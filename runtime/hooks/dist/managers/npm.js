// npm e npx. Todo subcomando que instala, inclusive os indiretos: `npm create x` roda
// `create-x`, e `npm uninstall x` reinstala o que faltar do package.json.
import { npmKey } from "../protected.js";
import { isDynamic } from "../shell/ast.js";
import { Denied, unreadable } from "../types.js";
import { emptyInstall, installing, isLocalDir, nothing, readSpec, requireKnownPaths, } from "./common.js";
import { asksHelp, flagOn, parseArgs, values } from "./flags.js";
import { NPM_ALIASES, NPM_BOOL, NPM_COMMANDS, NPM_SHORT, NPM_VALUE } from "./npm-tables.js";
const LOG_SHORTCUTS = ["d", "dd", "ddd", "q", "quiet", "s", "silent", "verbose"];
/** Flags de versões antigas do npm que ainda aparecem em tutoriais. */
const LEGACY = ["unsafe-perm", "shrinkwrap", "install"];
const NPM_FLAGS = {
    bool: new Set([...NPM_BOOL, ...LOG_SHORTCUTS, ...LEGACY]),
    value: NPM_VALUE,
    short: { ...NPM_SHORT, d: "d", q: "q", s: "s" },
    npmStyle: true,
};
/** No npx, `-p` é o pacote; no npm, é `--parseable`. */
const NPX_FLAGS = { ...NPM_FLAGS, short: { ...NPM_FLAGS.short, p: "package" } };
const PROJECT_COMMANDS = new Set(["ci", "install-ci-test", "update", "uninstall", "dedupe"]);
/** Resolve apelido e abreviação como o npm: `npm isntall`, `npm upd`. */
export function npmCommand(name) {
    const kebab = name.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
    if (NPM_COMMANDS.has(kebab))
        return kebab;
    if (Object.hasOwn(NPM_ALIASES, kebab))
        return NPM_ALIASES[kebab];
    const all = [...NPM_COMMANDS, ...Object.keys(NPM_ALIASES)];
    const targets = new Set(all.filter((c) => c.startsWith(kebab)).map((c) => NPM_ALIASES[c] ?? c));
    return targets.size === 1 ? [...targets][0] : undefined;
}
export function readNpm(args, ctx) {
    const { subcommand, before, after } = splitSubcommand(args);
    if (subcommand === undefined)
        return nothing();
    if (isDynamic(subcommand))
        throw unreadable("dynamic", subcommand);
    const command = npmCommand(subcommand);
    if (command === undefined)
        throw unreadable("unknown_subcommand", `npm ${subcommand}`);
    const all = [...before, ...after];
    switch (command) {
        case "install":
        case "install-test":
        case "link":
            return install(parseArgs(all, NPM_FLAGS), command, ctx);
        case "audit": {
            const parsed = parseArgs(all, NPM_FLAGS);
            return parsed.positionals[0] === "fix" ? project(parsed, ctx, true) : nothing();
        }
        case "exec":
            return exec([...before, ...after], NPM_FLAGS, ctx);
        case "init":
            return init(parseArgs(all, NPM_FLAGS, { stopAtPositional: true }), ctx);
        case "config":
            return config(after);
        case "set":
            return config(["set", ...after]);
        case "pkg":
            // `allowScripts` no package.json é a lista de scripts liberados do npm 11 e 12.
            if (all.some((a) => /^allowScripts\b/.test(a))) {
                throw new Denied("SELF_PROTECTION", "protection", "allowScripts");
            }
            return nothing();
        case "approve-scripts":
            throw new Denied("SELF_PROTECTION", "protection", `npm ${subcommand}`);
        case "install-scripts":
            if (after.some((a) => a.startsWith("a"))) {
                throw new Denied("SELF_PROTECTION", "protection", `npm ${subcommand}`);
            }
            return nothing();
        case "rebuild":
            if (scriptsOn(parseArgs(all, NPM_FLAGS))) {
                throw new Denied("SELF_PROTECTION", "protection", "npm rebuild --ignore-scripts=false");
            }
            return nothing();
        case "explore": {
            const dash = after.indexOf("--");
            return dash === -1 ? nothing() : { ...nothing(), run: after.slice(dash + 1) };
        }
        default:
            return PROJECT_COMMANDS.has(command)
                ? project(parseArgs(all, NPM_FLAGS), ctx, command === "update")
                : nothing();
    }
}
export function readNpx(args, ctx) {
    return exec(args, NPX_FLAGS, ctx);
}
/** O subcomando é o primeiro argumento que não é flag nem valor de flag. */
function splitSubcommand(args) {
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (!arg.startsWith("-")) {
            return { subcommand: arg, before: args.slice(0, i), after: args.slice(i + 1) };
        }
        const name = arg.replace(/^-+/, "");
        const known = NPM_FLAGS.short[name] ?? name;
        if (!arg.includes("=") && NPM_FLAGS.value.has(known))
            i++;
    }
    return { subcommand: undefined, before: args, after: [] };
}
const scriptsOn = (parsed) => flagOn(parsed, "ignore-scripts") === false ||
    flagOn(parsed, "dangerously-allow-all-scripts") === true ||
    values(parsed, "allow-scripts").length > 0;
function guard(parsed) {
    for (const flag of parsed.flags) {
        const protection = npmKey(flag.name);
        if (protection === undefined || flag.name === "ignore-scripts")
            continue;
        // Religar script é decisão do core (INSTALL_SCRIPT), não autoproteção.
        if (/allow.*scripts$/.test(flag.name))
            continue;
        throw new Denied("SELF_PROTECTION", protection, `--${flag.name}`);
    }
}
function base(parsed, ctx) {
    guard(parsed);
    const prefix = values(parsed, "prefix").at(-1);
    if (prefix !== undefined && isDynamic(prefix))
        throw unreadable("dynamic", prefix);
    const out = emptyInstall("npm", prefix === undefined ? ctx.cwd : ctx.resolveDir(ctx.cwd, prefix));
    out.scriptsEnabled = scriptsOn(parsed);
    out.scriptsOff = flagOn(parsed, "ignore-scripts") === true;
    out.global = flagOn(parsed, "global") === true || values(parsed, "location").at(-1) === "global";
    return out;
}
function addSpecs(out, specs) {
    for (const spec of specs) {
        if (isLocalDir(spec))
            out.localProjects.push(spec.replace(/^file:/, ""));
        else
            out.packages.push(readSpec("npm", spec));
    }
}
function install(parsed, command, ctx) {
    if (asksHelp(parsed))
        return nothing();
    const out = base(parsed, ctx);
    addSpecs(out, parsed.positionals);
    // `npm install x` também instala o resto do package.json; `npm install -g x`, não.
    out.project = !out.global || parsed.positionals.length === 0;
    if (command === "link" && parsed.positionals.length === 0)
        out.project = true;
    requireKnownPaths(out);
    return installing(out);
}
function project(parsed, ctx, upgrade) {
    if (asksHelp(parsed))
        return nothing();
    const out = base(parsed, ctx);
    // Global sem nome de pacote só mexe no que já está instalado.
    if (out.global)
        return nothing();
    out.project = true;
    out.upgrade = upgrade;
    requireKnownPaths(out);
    return installing(out);
}
function exec(args, table, ctx) {
    const parsed = parseArgs(args, table, { stopAtPositional: true });
    if (asksHelp(parsed))
        return nothing();
    const out = base(parsed, ctx);
    out.action = "exec";
    const [first, ...rest] = parsed.positionals;
    const packages = values(parsed, "package");
    const call = values(parsed, "call").at(-1);
    // `npx --no x` e `npx --no-install x` só rodam o que já está instalado.
    const offline = flagOn(parsed, "yes") === false || flagOn(parsed, "install") === false;
    if (packages.length > 0)
        addSpecs(out, packages);
    else if (first !== undefined && call === undefined)
        addSpecs(out, [first]);
    requireKnownPaths(out);
    const reading = offline || out.packages.length + out.localProjects.length === 0 ? nothing() : installing(out);
    if (call !== undefined)
        reading.shell = call;
    else if (first !== undefined)
        reading.run = [commandName(first), ...rest];
    return reading;
}
/** `npm@10` → `npm`; `@scope/tool@1` → `tool`. */
const commandName = (spec) => spec.replace(/(.)@[^/]*$/, "$1").replace(/^.*\//, "");
function init(parsed, ctx) {
    const [initializer] = parsed.positionals;
    if (initializer === undefined)
        return nothing();
    const out = base(parsed, ctx);
    out.action = "exec";
    addSpecs(out, [createName(initializer)]);
    requireKnownPaths(out);
    return installing(out);
}
/** `vite@latest` → `create-vite@latest`; `@org` → `@org/create`; `@org/x` → `@org/create-x`. */
export function createName(initializer) {
    if (isDynamic(initializer))
        throw unreadable("dynamic", initializer);
    if (/^[\w.-]+\/|:|^\./.test(initializer))
        return initializer;
    const scoped = /^(@[^/@]+)(?:\/([^@]+))?(@.*)?$/.exec(initializer);
    if (scoped) {
        const [, scope, name, version = ""] = scoped;
        return name ? `${scope}/create-${name}${version}` : `${scope}/create${version}`;
    }
    return `create-${initializer}`;
}
function config(args) {
    const [action, ...rest] = args.filter((a) => !a.startsWith("-"));
    if (action === undefined || !/^(?:set|delete|rm|del|edit|fix)$/.test(action))
        return nothing();
    if (action === "edit" || rest.some(isDynamic)) {
        throw new Denied("SELF_PROTECTION", "protection", `npm config ${action}`);
    }
    // Aceita `set chave valor` e `set chave=valor`; o valor nunca parece chave protegida.
    for (const item of rest) {
        const key = item.split("=")[0];
        const protection = npmKey(key) ?? (/registry$|_auth/i.test(key) ? "registry" : undefined);
        if (protection)
            throw new Denied("SELF_PROTECTION", protection, `npm config ${action} ${key}`);
    }
    return nothing();
}
//# sourceMappingURL=npm.js.map