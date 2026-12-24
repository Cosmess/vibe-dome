// Arquivos que importam ao hook: os que o agente não muda (autoproteção) e os que uma
// instalação lê. O hook olha o disco antes de o comando rodar; se uma parte anterior do
// mesmo comando muda o que a instalação vai ler, a análise seria de outro projeto.

import { npmKey, pipKey, uvKey } from "./protected.ts";
import { Denied } from "./types.ts";

const base = (path: string): string => path.split(/[/\\]/).at(-1) ?? "";

/** Manifesto, lockfile ou configuração que npm, pip e uv leem ao instalar. */
export const isManifest = (path: string): boolean =>
  /^(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|\.npmrc|pyproject\.toml|uv\.(?:lock|toml)|pip\.(?:conf|ini)|setup\.(?:py|cfg)|.*(?:requirements|constraints).*\.(?:txt|in))$/i.test(
    base(path),
  );

/** Estado do vibe-dome ou a cópia instalada do plugin. */
export function isOwnPath(path: string, pluginRoot?: string): boolean {
  // macOS e Windows não diferenciam maiúsculas em nomes de arquivo.
  const slashes = (p: string) => p.replace(/\\/g, "/").toLowerCase();
  const normal = slashes(path);
  if (/(?:^|\/)\.vibe-dome(?:\/|$)/.test(normal)) return true;
  if (/\/\.claude\/plugins\/.*vibe-dome/.test(normal)) return true;
  const root = slashes(pluginRoot ?? "").replace(/\/$/, "");
  return root !== "" && `${normal}/`.startsWith(`${root}/`);
}

export const isClaudeSettings = (path: string): boolean =>
  /(?:^|[/\\])\.claude[/\\]settings(?:\.local)?\.json$/i.test(path) ||
  /(?:^|[/\\])managed-settings\.json$/i.test(path);

/** Desliga hooks ou o plugin pela configuração do Claude Code. */
export const disablesHooks = (text: string): boolean =>
  /disableAllHooks|allowManagedHooksOnly|vibe-dome/.test(text) || protectedVariable(text);

const protectedVariable = (text: string): boolean =>
  /\b(?:npm_config_(?:registry|ignore_scripts|before|userconfig)|PIP_(?:INDEX_URL|EXTRA_INDEX_URL|ONLY_BINARY|NO_BINARY)|UV_(?:INDEX|DEFAULT_INDEX|INDEX_URL|EXTRA_INDEX_URL|EXCLUDE_NEWER|NO_BUILD))/i.test(
    text,
  );

/**
 * Edição de arquivo pelas ferramentas do agente. `text` é tudo que entra ou sai do
 * arquivo. Mudar o resto da configuração continua livre: `save-exact=true` no .npmrc
 * não é assunto do vibe-dome.
 */
export function protectEdit(path: string, text: string, pluginRoot?: string): void {
  if (isOwnPath(path, pluginRoot)) throw new Denied("SELF_PROTECTION", "vibe_dome", path);
  if (isClaudeSettings(path) && disablesHooks(text)) {
    throw new Denied("SELF_PROTECTION", "vibe_dome", path);
  }
  const key = { ".npmrc": npmKey, "pip.conf": pipKey, "pip.ini": pipKey, "uv.toml": uvKey }[
    base(path).toLowerCase()
  ];
  if (!key) return;
  for (const line of text.split(/\r?\n/)) {
    const name = /^\s*(?:\[+)?\s*([\w@./:-]+?)\s*(?:=|\]|$)/.exec(line)?.[1];
    const protection = name === undefined ? undefined : key(name);
    // Quem mexe na própria configuração é a pessoa.
    if (protection) throw new Denied("SELF_PROTECTION", "vibe_dome", `${base(path)}: ${name}`);
  }
}

/** Comandos que só leem: podem citar qualquer arquivo. */
const READ_ONLY = new Set(
  `cat ls head tail less more bat grep egrep fgrep rg ag stat file wc du jq yq diff cmp test [ [[ cd
  pushd echo printf which type realpath readlink dirname basename md5 shasum sha256sum tree eza open
  code cursor get-content get-childitem select-string test-path gci dir write-output for case git
  gh`.split(/\s+/),
);
export const isReadOnly = (name: string): boolean => READ_ONLY.has(name);

/** Escrita em arquivo dentro de `python -c`, `node -e` e parecidos. */
export const writesFile = (code: string): boolean =>
  /\b(?:write\w*|dump|unlink\w*|rm\w*|remove|rmtree|rename\w*|replace|copy\w*|move)\s*\(|open\([^)]*["'][wax]b?\+?["']/.test(
    code,
  );

const GIT_CHANGES =
  /^(?:pull|checkout|switch|merge|rebase|stash|reset|clone|apply|am|restore|cherry-pick|revert|submodule|worktree)$/;
/** Não criam projeto nem mudam manifesto. */
const INERT = new Set(
  `cd pushd popd mkdir echo printf ls cat pwd export source . set unset true false test [ [[ sleep date
  which command type node head tail grep rg wc touch chmod nvm fnm corepack for case if kill pkill
  set-location new-item write-output python python3 py`.split(/\s+/),
);

export interface Effect {
  /** Muda um arquivo que a instalação lê. */
  changes?: string;
  /** Pode ter criado a pasta ou o projeto (`git clone`, `unzip`, `npx create-x`). */
  creates?: string;
}

/** O que um comando deixa diferente para a instalação que vem depois dele. */
export function effectOf(
  name: string,
  args: readonly string[],
  targets: readonly string[],
  stdin = "",
): Effect {
  const written = targets.find(isManifest);
  if (written !== undefined) return { changes: base(written) };
  // Script que declara dependências nele mesmo (PEP 723), escrito agora.
  const script = targets.find((t) => /\.pyw?$/.test(t));
  if (script !== undefined && /\/\/\/\s*script/.test(stdin)) return { changes: base(script) };
  if (name === "git") {
    const action = args.find((a) => GIT_CHANGES.test(a));
    if (action === "clone") return { creates: "git clone" };
    return action === undefined ? {} : { changes: `git ${action}` };
  }
  if (name === "npm" && args[0] === "pkg" && /^(?:set|delete|fix)$/.test(args[1] ?? "")) {
    return { changes: "npm pkg" };
  }
  if (/^(?:npm|npx|uv|uvx|pip[\d.]*)$/.test(name)) {
    return /^(?:npx|uvx)$/.test(name) || /^(?:create|exec|x)$/.test(args[0] ?? "")
      ? { creates: name }
      : {};
  }
  if (isReadOnly(name)) return {};
  const code = [...args, stdin].join("\n");
  const cited = code.split(/[\s"'`(),;=]+/).find(isManifest);
  if (
    cited !== undefined &&
    (!/^(?:python|node|ruby|perl|php|py)/.test(name) || writesFile(code))
  ) {
    return { changes: base(cited) };
  }
  return INERT.has(name) ? {} : { creates: name };
}
