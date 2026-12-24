// Adaptador do Claude Code para o evento PreToolUse.
//
// Liberado: nenhuma saída, para a confirmação normal do Claude Code continuar valendo.
// Bloqueado: `deny` com o motivo. Qualquer erro interno também é `deny` (falha fechada).

import { homedir } from "node:os";
import { join } from "node:path";
import { DiskCache, defaultRunner, Engine, type Runner, type TreeResolver } from "@vibe-dome/core";
import { decide } from "../decide.ts";
import { exceptionsFrom } from "../exceptions.ts";
import { protectEdit } from "../files.ts";
import { t } from "../language.ts";
import { denialMessage } from "../messages.ts";
import { readText } from "../project/files.ts";
import { readCommand } from "../reader.ts";
import { savePending } from "../rebuild.ts";
import { type CommandReading, Denied, type HookDenial } from "../types.ts";

export interface HookDeps {
  engine?: Engine;
  runner?: Runner;
  resolver?: TreeResolver;
  env?: NodeJS.ProcessEnv;
  home?: string;
  platform?: NodeJS.Platform;
  stateDir?: string;
  /** Prazo da decisão inteira, menor que o `timeout` do hooks.json. */
  timeoutMs?: number;
}

/** O hooks.json dá 120 s; aqui a resposta sai antes, com explicação. */
export const HOOK_TIMEOUT_MS = 100_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v : "");

export function denyOutput(reason: string): string {
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  });
}

/** Recebe o JSON do Claude Code e devolve o que imprimir: "" libera. */
export async function preToolUse(input: string, deps: HookDeps = {}): Promise<string> {
  try {
    return await respond(input, deps);
  } catch (error) {
    return denyOutput(
      t(
        `vibe-dome não conseguiu verificar este comando (${(error as Error).message}). Por segurança ele foi parado. Tente uma vez mais; se repetir, avise a pessoa.`,
        `vibe-dome could not check this command (${(error as Error).message}). It was stopped to be safe. Try once more; if it happens again, tell the person, in their language.`,
      ),
    );
  }
}

async function respond(input: string, deps: HookDeps): Promise<string> {
  // O Windows PowerShell 5.1 põe um BOM na frente do que repassa ao Node.
  const event: unknown = JSON.parse(input.replace(/^\uFEFF/, ""));
  if (!isObj(event) || !isObj(event.tool_input)) throw new Error("unexpected hook input");
  const tool = event.tool_input;
  const env = deps.env ?? process.env;
  const pluginRoot = env.CLAUDE_PLUGIN_ROOT;

  let reading: CommandReading;
  if (
    event.tool_name === "Bash" ||
    event.tool_name === "PowerShell" ||
    event.tool_name === "Monitor"
  ) {
    if (typeof tool.command !== "string") {
      // O Monitor também vigia sem comando de shell.
      if (event.tool_name === "Monitor") return "";
      throw new Error("missing command");
    }
    reading = readCommand(tool.command, {
      shell: event.tool_name === "PowerShell" ? "powershell" : "bash",
      cwd: text(event.cwd) || process.cwd(),
      home: deps.home ?? homedir(),
      platform: deps.platform ?? process.platform,
      ...(pluginRoot ? { pluginRoot } : {}),
    });
  } else reading = readEdit(tool, pluginRoot);
  if (reading.denials.length + reading.installs.length === 0) return "";

  const home = deps.home ?? homedir();
  const stateDir = deps.stateDir ?? join(home, ".vibe-dome");
  const decision = await withDeadline(
    decide(reading, {
      engine:
        deps.engine ?? new Engine({ cache: new DiskCache(), exceptions: exceptionsFrom(stateDir) }),
      runner: deps.runner ?? defaultRunner,
      ...(deps.resolver ? { resolver: deps.resolver } : {}),
      env,
      home,
      platform: deps.platform ?? process.platform,
      stateDir,
    }),
    deps.timeoutMs ?? HOOK_TIMEOUT_MS,
  );
  if (decision.decision === "deny") return denyOutput(denialMessage(decision));
  savePending(stateDir, text(event.tool_use_id), decision.rebuilds);
  return "";
}

/** Edit, Write e NotebookEdit: só a autoproteção se aplica. */
function readEdit(tool: Obj, pluginRoot: string | undefined): CommandReading {
  const path = text(tool.file_path) || text(tool.notebook_path);
  const changed = [tool.content, tool.old_string, tool.new_string, tool.new_source].map(text);
  // Liberar script pelo `allowScripts` do package.json (npm 11 e 12) é decisão da pessoa.
  if (/package\.json$/.test(path) && changed.join("\n").includes('"allowScripts"')) {
    const before = text(tool.old_string) || (readText(path) ?? "");
    if (!before.includes('"allowScripts"')) {
      const denial = { code: "SELF_PROTECTION", reason: "vibe_dome", detail: "allowScripts" };
      return { installs: [], denials: [denial as HookDenial] };
    }
  }
  try {
    if (path !== "") protectEdit(path, changed.join("\n"), pluginRoot);
  } catch (error) {
    if (!(error instanceof Denied)) throw error;
    return { installs: [], denials: [error.denial] };
  }
  return { installs: [], denials: [] };
}

async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            t(
              `a verificação passou de ${Math.round(ms / 1000)} s`,
              `the check took more than ${Math.round(ms / 1000)} s`,
            ),
          ),
        ),
      ms,
    );
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
