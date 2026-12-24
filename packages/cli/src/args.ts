// Leitura dos argumentos da CLI, sem dependência externa.

export class UsageError extends Error {}

export interface Args {
  command: string | undefined;
  positionals: string[];
  json: boolean;
  offline: boolean;
  tree: boolean;
  help: boolean;
  version: boolean;
  cwd: string | undefined;
  tool: "pip" | "uv" | undefined;
  python: string | undefined;
}

const VALUE_FLAGS = new Set(["--cwd", "--tool", "--python"]);

export function parseArgs(argv: string[]): Args {
  const args: Args = {
    command: undefined,
    positionals: [],
    json: false,
    offline: false,
    tree: true,
    help: false,
    version: false,
    cwd: undefined,
    tool: undefined,
    python: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === "--") {
      args.positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const [flag, inline] = arg.includes("=")
        ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)]
        : [arg, undefined];
      if (VALUE_FLAGS.has(flag as string)) {
        const value = inline ?? argv[++i];
        if (value === undefined || value === "")
          throw new UsageError(`${flag} precisa de um valor`);
        if (flag === "--cwd") args.cwd = value;
        else if (flag === "--python") args.python = value;
        else if (value === "pip" || value === "uv") args.tool = value;
        else throw new UsageError("--tool aceita pip ou uv");
        continue;
      }
      if (inline !== undefined) throw new UsageError(`${flag} não aceita valor`);
      if (flag === "--json") args.json = true;
      else if (flag === "--offline") args.offline = true;
      else if (flag === "--no-tree") args.tree = false;
      else if (flag === "--help") args.help = true;
      else if (flag === "--version") args.version = true;
      else throw new UsageError(`opção desconhecida: ${flag}`);
      continue;
    }
    if (arg === "-h") args.help = true;
    else if (arg.startsWith("-") && arg !== "-") throw new UsageError(`opção desconhecida: ${arg}`);
    else if (args.command === undefined) args.command = arg;
    else args.positionals.push(arg);
  }
  return args;
}
