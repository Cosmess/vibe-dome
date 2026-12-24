// Leitura dos argumentos da CLI, sem dependência externa.
import { t } from "../../hooks/dist/index.js";
export class UsageError extends Error {
}
const unknown = (flag) => new UsageError(t(`opção desconhecida: ${flag}`, `unknown option: ${flag}`));
const VALUE_FLAGS = new Set(["--cwd", "--tool"]);
export function parseArgs(argv) {
    const args = {
        command: undefined,
        positionals: [],
        json: false,
        offline: false,
        tree: true,
        help: false,
        version: false,
        cwd: undefined,
        tool: undefined,
    };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === "--") {
            args.positionals.push(...argv.slice(i + 1));
            break;
        }
        if (arg.startsWith("--")) {
            const [flag, inline] = arg.includes("=")
                ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)]
                : [arg, undefined];
            if (VALUE_FLAGS.has(flag)) {
                const value = inline ?? argv[++i];
                if (value === undefined || value === "")
                    throw new UsageError(t(`${flag} precisa de um valor`, `${flag} needs a value`));
                if (flag === "--cwd")
                    args.cwd = value;
                else if (value === "pip" || value === "uv")
                    args.tool = value;
                else
                    throw new UsageError(t("--tool aceita pip ou uv", "--tool accepts pip or uv"));
                continue;
            }
            if (inline !== undefined)
                throw new UsageError(t(`${flag} não aceita valor`, `${flag} does not take a value`));
            if (flag === "--json")
                args.json = true;
            else if (flag === "--offline")
                args.offline = true;
            else if (flag === "--no-tree")
                args.tree = false;
            else if (flag === "--help")
                args.help = true;
            else if (flag === "--version")
                args.version = true;
            else
                throw unknown(flag);
            continue;
        }
        if (arg === "-h")
            args.help = true;
        else if (arg.startsWith("-") && arg !== "-")
            throw unknown(arg);
        else if (args.command === undefined)
            args.command = arg;
        else
            args.positionals.push(arg);
    }
    return args;
}
//# sourceMappingURL=args.js.map