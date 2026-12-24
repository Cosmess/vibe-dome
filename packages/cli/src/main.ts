// Comandos `check` e `scan`. Saída: 0 liberado, 1 bloqueado, 2 erro de uso ou interno
// (SPEC, "Contrato do core"). `--json` imprime o resultado do core.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Cache,
  check,
  DEFAULT_LIMITS,
  DiskCache,
  defaultRunner,
  type Ecosystem,
  Engine,
  type FetchLike,
  type LocalBase,
  type PackageRequest,
  parseSpec,
  ResolutionError,
  type Runner,
  readProject,
  resolveNpmTree,
  resolvePythonTree,
  SpecError,
  scan,
  type TreeResolver,
} from "@vibe-dome/core";
import { type Args, parseArgs, UsageError } from "./args.ts";
import { formatCheck, formatScan } from "./messages.ts";

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cwd: string;
}

/** Dependências trocáveis nos testes; em uso real, os padrões. */
export interface Deps {
  fetch?: FetchLike;
  runner?: Runner;
  now?: () => Date;
  cache?: Cache;
  base?: LocalBase;
}

export const EXIT = { allow: 0, deny: 1, error: 2 } as const;

const USAGE = `Uso:
  vibe-dome check <npm|pypi> <pacote...> [--json] [--offline] [--no-tree] [--cwd <pasta>]
                  [--tool pip|uv] [--python <executável>]
  vibe-dome scan [--json] [--offline] [--cwd <pasta>]

check   Verifica pacotes antes de instalar, com as dependências que entrariam.
scan    Procura malware conhecido nas versões que o projeto já tem.

Saída: 0 liberado, 1 bloqueado, 2 erro.`;

function version(): string {
  try {
    const dir = dirname(fileURLToPath(import.meta.url));
    return (
      JSON.parse(readFileSync(join(dir, "..", "package.json"), "utf8")) as { version: string }
    ).version;
  } catch {
    return "desconhecida";
  }
}

function engineFor(args: Args, deps: Deps): Engine {
  return new Engine({
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
    cache: deps.cache ?? new DiskCache(),
    ...(deps.base ? { base: deps.base } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    offline: args.offline,
  });
}

function ecosystemOf(text: string | undefined): Ecosystem {
  if (text === "npm") return "npm";
  if (text === "pypi" || text === "pip" || text === "python") return "pypi";
  throw new UsageError("informe o ecossistema: npm ou pypi");
}

function resolverFor(ecosystem: Ecosystem, args: Args, cwd: string, deps: Deps): TreeResolver {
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
      ...(args.python ? { pip: [args.python, "-m", "pip"] } : {}),
      projectDir: cwd,
      before,
      runner,
      timeoutMs,
    });
  };
}

async function runCheck(args: Args, io: Io, deps: Deps): Promise<number> {
  const [eco, ...specs] = args.positionals;
  const ecosystem = ecosystemOf(eco);
  if (specs.length === 0) throw new UsageError("informe pelo menos um pacote");
  const packages: PackageRequest[] = specs.map((s) => parseSpec(ecosystem, s));
  const cwd = resolve(io.cwd, args.cwd ?? ".");
  const engine = engineFor(args, deps);
  const result = await check(engine, {
    packages,
    ...(args.tree ? { resolver: resolverFor(ecosystem, args, cwd, deps) } : {}),
  });
  io.stdout(args.json ? JSON.stringify(result, null, 2) : formatCheck(result, ecosystem));
  return result.decision === "allow" ? EXIT.allow : EXIT.deny;
}

async function runScan(args: Args, io: Io, deps: Deps): Promise<number> {
  if (args.positionals.length > 0) throw new UsageError("scan não recebe pacotes");
  const cwd = resolve(io.cwd, args.cwd ?? ".");
  const trees = await readProject(cwd);
  if (trees.length === 0) {
    throw new UsageError("nenhum package-lock.json, uv.lock ou requirements.txt nesta pasta");
  }
  const engine = engineFor(args, deps);
  const reports = [];
  for (const tree of trees)
    reports.push({
      file: tree.file,
      ecosystem: tree.ecosystem,
      ...(await scan(engine, tree.nodes)),
    });
  if (args.json) io.stdout(JSON.stringify(reports, null, 2));
  else io.stdout(reports.map((r) => formatScan(r.file, r, r.ecosystem)).join("\n\n"));
  return reports.some((r) => r.findings.length > 0) ? EXIT.deny : EXIT.allow;
}

export async function run(argv: string[], io: Io, deps: Deps = {}): Promise<number> {
  try {
    const args = parseArgs(argv);
    if (args.version) {
      io.stdout(version());
      return EXIT.allow;
    }
    if (args.help || args.command === undefined) {
      io.stdout(USAGE);
      return args.help ? EXIT.allow : EXIT.error;
    }
    if (args.command === "check") return await runCheck(args, io, deps);
    if (args.command === "scan") return await runScan(args, io, deps);
    throw new UsageError(`comando desconhecido: ${args.command}`);
  } catch (error) {
    if (error instanceof UsageError || error instanceof SpecError) {
      io.stderr(`vibe-dome: ${error.message}\n\n${USAGE}`);
    } else if (error instanceof ResolutionError) {
      io.stderr(`vibe-dome: ${error.message}`);
    } else {
      io.stderr(`vibe-dome: erro interno: ${(error as Error).message}`);
    }
    return EXIT.error;
  }
}
