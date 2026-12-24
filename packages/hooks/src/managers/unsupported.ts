// Gerenciadores que o MVP reconhece só para negar (ADR-0008). Rodar script do projeto
// (`pnpm dev`, `yarn build`, `poetry run pytest`) continua livre.

import { isDynamic } from "../shell/ast.ts";
import { Denied, unreadable } from "../types.ts";
import { type ManagerReading, nothing } from "./common.ts";
import { words } from "./flags.ts";

interface Unsupported {
  installs: ReadonlySet<string>;
  /** Sem subcomando, instala o projeto (`yarn`) ou roda pacote (`bunx x`). */
  bare?: boolean;
  /** Subcomandos que rodam outro comando. */
  runs?: ReadonlySet<string>;
}

const set = (text: string): ReadonlySet<string> => new Set(words(text));

const MANAGERS: Readonly<Record<string, Unsupported>> = {
  pnpm: {
    installs: set(`add install i dlx update up upgrade create link ln ci install-test it dedupe
      fetch import remove rm uninstall un prune approve-builds rebuild rb`),
    runs: set("exec"),
  },
  yarn: {
    installs: set(`add install dlx up upgrade upgrade-interactive create global import link remove
      dedupe rebuild`),
    bare: true,
    runs: set("exec"),
  },
  bun: { installs: set("add a install i ci x update create c link remove rm") },
  poetry: { installs: set("add install update sync remove self"), runs: set("run") },
  pipenv: { installs: set("install sync update upgrade uninstall"), runs: set("run") },
  pdm: { installs: set("add install sync update remove use"), runs: set("run") },
  rye: { installs: set("add sync install tools remove"), runs: set("run") },
  pipx: { installs: set("install install-all run inject upgrade upgrade-all reinstall") },
  deno: { installs: set("add install i") },
};
const RUNNERS = set("bunx pnpx pnx easy_install");

export const isUnsupported = (name: string): boolean =>
  Object.hasOwn(MANAGERS, name) || RUNNERS.has(name);

export function readUnsupported(name: string, args: readonly string[]): ManagerReading {
  const denied = () => new Denied("UNSUPPORTED_MANAGER", "manager", name);
  const manager = MANAGERS[name];
  if (!manager) {
    if (args.every((a) => /^-(?:h|v|-help|-version)$/.test(a))) return nothing();
    throw denied();
  }
  const positionals = args.filter((a) => !a.startsWith("-"));
  const first = positionals[0];
  if (first === undefined) {
    const asks = args.some((a) => /^(?:-h|-v|-V|--help|--version)$/.test(a));
    if (manager.bare && !asks) throw denied();
    return nothing();
  }
  if (isDynamic(first)) throw unreadable("dynamic", `${name} ${first}`);
  // `pnpm --filter web add x`: com flag antes, o subcomando pode não ser o primeiro.
  const flagged = args[0]?.startsWith("-") === true;
  if (
    manager.installs.has(first) ||
    (flagged && positionals.some((p) => manager.installs.has(p)))
  ) {
    throw denied();
  }
  // `deno run npm:x` baixa e roda o pacote.
  if (positionals.some((p) => p.startsWith("npm:"))) throw denied();
  if (
    /^(?:config|c)$/.test(first) &&
    positionals.some((p) => /registry|ignore-scripts|index/i.test(p))
  ) {
    if (/^(?:set|delete|rm)$/.test(positionals[1] ?? "")) {
      throw new Denied("SELF_PROTECTION", "registry", `${name} config`);
    }
  }
  if (manager.runs?.has(first)) {
    return { ...nothing(), run: args.slice(args.indexOf(first) + 1) };
  }
  return nothing();
}
