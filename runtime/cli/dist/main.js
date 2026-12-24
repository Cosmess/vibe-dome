// Entrada da CLI. Saída: 0 liberado, 1 bloqueado, 2 erro de uso ou interno
// (SPEC, "Contrato do core"). `--json` imprime o resultado do core.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { check, DEFAULT_LIMITS, DiskCache, defaultRunner, Engine, parseSpec, ResolutionError, readProject, resolveNpmTree, resolvePythonTree, SpecError, scan, } from "../../core/dist/index.js";
import { exceptionsFrom, t } from "../../hooks/dist/index.js";
import { allow } from "./allow.js";
import { parseArgs, UsageError } from "./args.js";
import { doctor, formatDoctor } from "./doctor.js";
import { NotHumanError, requireHuman } from "./human.js";
import { formatCheck, formatScan } from "./messages.js";
import { remove } from "./remove.js";
export const EXIT = { allow: 0, deny: 1, error: 2 };
const USAGE_PT = `Uso:
  vibe-dome check <npm|pypi> <pacote...> [--json] [--offline] [--no-tree] [--cwd <pasta>]
                  [--tool pip|uv]
  vibe-dome scan [--json] [--offline] [--cwd <pasta>]
  vibe-dome doctor [--json]
  vibe-dome allow <npm|pypi> <pacote>
  vibe-dome remove

check   Verifica pacotes antes de instalar, com as dependências que entrariam.
scan    Procura malware conhecido nas versões que o projeto já tem.
doctor  Confere se o plugin está instalado e bloqueando.
allow   Libera um pacote bloqueado, numa versão. Só para você, no terminal.
remove  Tira o plugin e apaga os dados do vibe-dome. Só para você, no terminal.

Saída: 0 liberado ou protegido, 1 bloqueado ou não protegido, 2 erro.`;
const USAGE_EN = `Usage:
  vibe-dome check <npm|pypi> <package...> [--json] [--offline] [--no-tree] [--cwd <folder>]
                  [--tool pip|uv]
  vibe-dome scan [--json] [--offline] [--cwd <folder>]
  vibe-dome doctor [--json]
  vibe-dome allow <npm|pypi> <package>
  vibe-dome remove

check   Checks packages before installing, with the dependencies they would bring.
scan    Looks for known malware in the versions the project already has.
doctor  Says whether the plugin is installed and blocking.
allow   Allows one version of a blocked package. Only for you, in the terminal.
remove  Removes the plugin and deletes vibe-dome's data. Only for you, in the terminal.

Exit code: 0 allowed or protected, 1 blocked or not protected, 2 error.`;
const usage = () => t(USAGE_PT, USAGE_EN);
function version() {
    try {
        const dir = dirname(fileURLToPath(import.meta.url));
        return JSON.parse(readFileSync(join(dir, "..", "package.json"), "utf8")).version;
    }
    catch {
        return t("desconhecida", "unknown");
    }
}
const stateDirOf = (deps) => join(deps.home ?? homedir(), ".vibe-dome");
function engineFor(args, deps, exceptions = true) {
    return new Engine({
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        cache: deps.cache ?? new DiskCache(),
        ...(deps.base ? { base: deps.base } : {}),
        ...(deps.now ? { now: deps.now } : {}),
        offline: args.offline,
        ...(exceptions ? { exceptions: exceptionsFrom(stateDirOf(deps)) } : {}),
    });
}
function ecosystemOf(text) {
    if (text === "npm")
        return "npm";
    if (text === "pypi" || text === "pip" || text === "python")
        return "pypi";
    throw new UsageError(t("informe o ecossistema: npm ou pypi", "give the ecosystem: npm or pypi"));
}
function resolverFor(ecosystem, args, cwd, deps) {
    const runner = deps.runner ?? defaultRunner;
    const now = deps.now ?? (() => new Date());
    const timeoutMs = DEFAULT_LIMITS.treeTimeoutMs;
    return (specs) => {
        const before = new Date(now().getTime() - DEFAULT_LIMITS.freshVersionMinAgeDays * 86_400_000);
        if (ecosystem === "npm")
            return resolveNpmTree({ specs, projectDir: cwd, before, runner, timeoutMs });
        return resolvePythonTree({
            specs,
            tool: args.tool ?? "pip",
            projectDir: cwd,
            before,
            runner,
            timeoutMs,
        });
    };
}
async function runCheck(args, io, deps) {
    const [eco, ...specs] = args.positionals;
    const ecosystem = ecosystemOf(eco);
    if (specs.length === 0)
        throw new UsageError(t("informe pelo menos um pacote", "give at least one package"));
    const packages = specs.map((s) => parseSpec(ecosystem, s));
    const cwd = resolve(io.cwd, args.cwd ?? ".");
    const engine = engineFor(args, deps);
    const result = await check(engine, {
        packages,
        ...(args.tree ? { resolver: resolverFor(ecosystem, args, cwd, deps) } : {}),
    });
    io.stdout(args.json ? JSON.stringify(result, null, 2) : formatCheck(result, ecosystem));
    return result.decision === "allow" ? EXIT.allow : EXIT.deny;
}
async function runScan(args, io, deps) {
    if (args.positionals.length > 0)
        throw new UsageError(t("scan não recebe pacotes", "scan does not take packages"));
    const cwd = resolve(io.cwd, args.cwd ?? ".");
    const trees = await readProject(cwd);
    if (trees.length === 0) {
        throw new UsageError(t("nenhum package-lock.json, uv.lock ou requirements.txt nesta pasta", "no package-lock.json, uv.lock or requirements.txt in this folder"));
    }
    const engine = engineFor(args, deps);
    const reports = [];
    for (const tree of trees)
        reports.push({
            file: tree.file,
            ecosystem: tree.ecosystem,
            ...(await scan(engine, tree.nodes)),
        });
    if (args.json)
        io.stdout(JSON.stringify(reports, null, 2));
    else
        io.stdout(reports.map((r) => formatScan(r.file, r, r.ecosystem)).join("\n\n"));
    return reports.some((r) => r.findings.length > 0) ? EXIT.deny : EXIT.allow;
}
async function runAllow(args, io, deps) {
    const ask = requireHuman(io.ask, "allow");
    const [eco, spec, ...rest] = args.positionals;
    const ecosystem = ecosystemOf(eco);
    if (spec === undefined || rest.length > 0)
        throw new UsageError(t("informe um pacote", "give one package"));
    const allowed = await allow({
        request: parseSpec(ecosystem, spec),
        engine: engineFor(args, deps, false),
        ask,
        print: io.stdout,
        stateDir: stateDirOf(deps),
        now: (deps.now ?? (() => new Date()))(),
    });
    return allowed ? EXIT.allow : EXIT.deny;
}
async function runDoctor(args, io, deps) {
    if (args.positionals.length > 0)
        throw new UsageError(t("doctor não recebe argumentos", "doctor takes no arguments"));
    const report = await doctor({
        ...claudeOptions(io, deps),
        home: deps.home ?? homedir(),
        env: deps.env ?? process.env,
        nodeVersion: deps.nodeVersion ?? process.versions.node,
    });
    io.stdout(args.json ? JSON.stringify(report, null, 2) : formatDoctor(report));
    return report.protected ? EXIT.allow : EXIT.deny;
}
async function runRemove(args, io, deps) {
    const ask = requireHuman(io.ask, "remove");
    if (args.positionals.length > 0)
        throw new UsageError(t("remove não recebe argumentos", "remove takes no arguments"));
    const removed = await remove({
        ...claudeOptions(io, deps),
        ask,
        print: io.stdout,
        stateDir: stateDirOf(deps),
    });
    return removed ? EXIT.allow : EXIT.deny;
}
const claudeOptions = (io, deps) => ({
    runner: deps.runner ?? defaultRunner,
    cwd: io.cwd,
    platform: deps.platform ?? process.platform,
});
export async function run(argv, io, deps = {}) {
    try {
        const args = parseArgs(argv);
        if (args.version) {
            io.stdout(version());
            return EXIT.allow;
        }
        if (args.help || args.command === undefined) {
            io.stdout(usage());
            return args.help ? EXIT.allow : EXIT.error;
        }
        if (args.command === "check")
            return await runCheck(args, io, deps);
        if (args.command === "scan")
            return await runScan(args, io, deps);
        if (args.command === "allow")
            return await runAllow(args, io, deps);
        if (args.command === "doctor")
            return await runDoctor(args, io, deps);
        if (args.command === "remove")
            return await runRemove(args, io, deps);
        throw new UsageError(t(`comando desconhecido: ${args.command}`, `unknown command: ${args.command}`));
    }
    catch (error) {
        if (error instanceof UsageError) {
            io.stderr(`vibe-dome: ${error.message}\n\n${usage()}`);
        }
        else if (error instanceof SpecError) {
            const text = t("não entendi o pacote pedido", "could not understand the requested package");
            io.stderr(`vibe-dome: ${text} (${error.message})\n\n${usage()}`);
        }
        else if (error instanceof ResolutionError || error instanceof NotHumanError) {
            io.stderr(`vibe-dome: ${error.message}`);
        }
        else {
            io.stderr(`vibe-dome: ${t("erro interno", "internal error")}: ${error.message}`);
        }
        return EXIT.error;
    }
}
//# sourceMappingURL=main.js.map