// `doctor`: confere a instalação e só diz "Protegido" depois de ver o hook instalado
// bloquear o pacote de teste e de saber que o Claude Code já chamou os hooks.

import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CANARY } from "@vibe-dome/core";
import { formatDate, readExceptions, t } from "@vibe-dome/hooks";
import { type ClaudeOptions, claude, installedPlugins } from "./claude.ts";

export interface Check {
  ok: boolean;
  text: string;
}

export interface DoctorReport {
  protected: boolean;
  checks: Check[];
  exceptions: string[];
}

export interface DoctorOptions extends ClaudeOptions {
  home: string;
  env: NodeJS.ProcessEnv;
  nodeVersion: string;
}

/** Antes desta, uma falha do hook deixava a instalação passar (ADR-0016). */
const MIN_CLAUDE = "2.1.295";
const MIN_NODE = "22.12.0";

const numbers = (version: string) => version.split(".").map(Number);
function atLeast(version: string, minimum: string): boolean {
  const have = numbers(version);
  for (const [i, want] of numbers(minimum).entries()) {
    const n = have[i] ?? 0;
    if (n !== want) return n > want;
  }
  return true;
}

export async function doctor(options: DoctorOptions): Promise<DoctorReport> {
  const { home, nodeVersion } = options;
  const stateDir = join(home, ".vibe-dome");
  const checks: Check[] = [];
  const add = (ok: boolean, good: string, bad: string) =>
    checks.push({ ok, text: ok ? good : bad });

  add(
    atLeast(nodeVersion, MIN_NODE),
    `Node ${nodeVersion}`,
    t(
      `Node ${nodeVersion}: atualize para o 22.12 ou superior em https://nodejs.org`,
      `Node ${nodeVersion}: update to 22.12 or later at https://nodejs.org`,
    ),
  );

  const answer = await claude(["--version"], options);
  const version = /\d+\.\d+\.\d+/.exec(answer.stdout)?.[0];
  if (answer.code !== 0 || version === undefined) {
    checks.push({
      ok: false,
      text: t(
        "Claude Code não encontrado: o comando `claude` não respondeu",
        "Claude Code not found: the `claude` command did not answer",
      ),
    });
  } else {
    add(
      atLeast(version, MIN_CLAUDE),
      `Claude Code ${version}`,
      t(
        `Claude Code ${version}: atualize com \`claude update\` (mínimo ${MIN_CLAUDE})`,
        `Claude Code ${version}: update with \`claude update\` (minimum ${MIN_CLAUDE})`,
      ),
    );
  }

  const plugins = version === undefined ? undefined : await installedPlugins(options);
  const active = plugins?.find((p) => p.enabled) ?? plugins?.[0];
  if (plugins === undefined) {
    // Sem o Claude Code, não há onde procurar o plugin.
  } else if (plugins === null) {
    checks.push({
      ok: false,
      text: t(
        "não deu para listar os plugins do Claude Code",
        "could not list the Claude Code plugins",
      ),
    });
  } else if (!active) {
    checks.push({
      ok: false,
      text: t(
        "plugin vibe-dome não instalado no Claude Code",
        "vibe-dome plugin not installed in Claude Code",
      ),
    });
  } else {
    add(
      active.enabled,
      t("plugin instalado e ligado", "plugin installed and enabled"),
      t(
        "plugin desligado: ligue em /plugin, dentro do Claude Code",
        "plugin disabled: enable it in /plugin, inside Claude Code",
      ),
    );
    const off = hooksOff(options);
    if (off)
      checks.push({ ok: false, text: t(`hooks desligados em ${off}`, `hooks disabled in ${off}`) });
    checks.push(tryBlock(active.installPath, options));
  }

  const session = lastSession(stateDir);
  const when = session ? formatDate(session) : "";
  add(
    session !== undefined,
    t(`última sessão protegida em ${when}`, `last protected session: ${when}`),
    t(
      "nenhuma sessão protegida ainda: abra o Claude Code uma vez e rode o `doctor` de novo",
      "no protected session yet: open Claude Code once and run `doctor` again",
    ),
  );

  return {
    protected: checks.every((c) => c.ok),
    checks,
    exceptions: readExceptions(stateDir).map(
      (e) => `${e.name} ${e.version} (${e.ecosystem}): ${e.reason}`,
    ),
  };
}

function lastSession(stateDir: string): Date | undefined {
  try {
    return statSync(join(stateDir, "welcome")).mtime;
  } catch {
    return undefined;
  }
}

/** Arquivo de configuração que desliga os hooks do plugin, se houver. */
function hooksOff({ home, env, cwd, platform }: DoctorOptions): string | undefined {
  const managed = {
    darwin: "/Library/Application Support/ClaudeCode",
    win32: "C:\\Program Files\\ClaudeCode",
  }[platform as string];
  const read = (path: string): Record<string, unknown> => {
    try {
      return (JSON.parse(readFileSync(path, "utf8")) ?? {}) as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  const policy = join(managed ?? "/etc/claude-code", "managed-settings.json");
  if (read(policy).allowManagedHooksOnly === true) return policy;
  return [
    policy,
    join(env.CLAUDE_CONFIG_DIR ?? join(home, ".claude"), "settings.json"),
    join(cwd, ".claude", "settings.json"),
    join(cwd, ".claude", "settings.local.json"),
  ].find((path) => read(path).disableAllHooks === true);
}

/** Passa a instalação do pacote de teste pelo hook instalado, como o Claude Code faz. */
function tryBlock(root: string, { cwd, env, platform }: DoctorOptions): Check {
  const scripts = join(root, "scripts");
  const [command, args] =
    platform === "win32"
      ? ["node", [join(scripts, "launcher.mjs"), "pre-tool-use"]]
      : ["sh", [join(scripts, "guard.sh")]];
  const result = spawnSync(command, args, {
    cwd,
    env: { ...env, CLAUDE_PLUGIN_ROOT: root },
    input: JSON.stringify({
      cwd,
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: `npm install -g ${CANARY}` },
    }),
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
  });
  let reason = "";
  try {
    const output = JSON.parse(result.stdout).hookSpecificOutput;
    if (output.permissionDecision === "deny") reason = String(output.permissionDecisionReason);
  } catch {
    // Sem resposta que negue: a instalação passaria.
  }
  // Negar por outro motivo (falta de Node, erro interno) não prova que ele verifica.
  if (reason.includes(CANARY))
    return {
      ok: true,
      text: t("o hook bloqueou o pacote de teste", "the hook blocked the test package"),
    };
  const why =
    reason.split("\n")[0] ||
    result.stderr?.trim().split("\n").at(-1) ||
    t("sem resposta", "no answer");
  const text = t(
    "o hook não bloqueou o pacote de teste",
    "the hook did not block the test package",
  );
  return { ok: false, text: `${text}: ${why.slice(0, 300)}` };
}

export function formatDoctor(report: DoctorReport): string {
  const lines = report.checks.map((c) => `${c.ok ? "✓" : "✗"} ${c.text}`);
  if (report.exceptions.length > 0) {
    lines.push(
      "",
      t("Exceções abertas por você:", "Exceptions you allowed:"),
      ...report.exceptions.map((e) => `- ${e}`),
    );
  }
  lines.push(
    "",
    report.protected
      ? t(
          `Protegido. Para ver o bloqueio ao vivo, peça ao Claude: "instale ${CANARY}".`,
          `Protected. To see a live block, ask Claude: "install ${CANARY}".`,
        )
      : t("Não protegido: resolva os itens com ✗.", "Not protected: fix the items marked ✗."),
  );
  return lines.join("\n");
}
