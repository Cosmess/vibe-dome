// Adaptador do Claude Code para o evento PreToolUse.
//
// Liberado: nenhuma saída, para a confirmação normal do Claude Code continuar valendo.
// Bloqueado: `deny` com o motivo. Qualquer erro interno também é `deny` (falha fechada).

import { homedir } from "node:os";
import { join } from "node:path";
import { DiskCache, defaultRunner, Engine, type Runner, type TreeResolver } from "@vibe-dome/core";
import { decide } from "../decide.ts";
import { protectEdit } from "../files.ts";
import { denialMessage } from "../messages.ts";
import { readCommand } from "../reader.ts";
import { type CommandReading, Denied } from "../types.ts";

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
      `vibe-dome não conseguiu verificar este comando (${(error as Error).message}). ` +
        "Por segurança ele foi parado. Tente uma vez mais; se repetir, avise a pessoa.",
    );
  }
}

async function respond(input: string, deps: HookDeps): Promise<string> {
  // O Windows PowerShell 5.1 põe um BOM na frente do que repassa ao Node.
  const event: unknown = JSON.parse(input.replace(/^\uFEFF/, ""));
  if (!isObj(event) || !isObj(event.tool_input)) throw new Error("entrada inesperada do hook");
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
      throw new Error("comando ausente");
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
  const decision = await withDeadline(
    decide(reading, {
      engine: deps.engine ?? new Engine({ cache: new DiskCache() }),
      runner: deps.runner ?? defaultRunner,
      ...(deps.resolver ? { resolver: deps.resolver } : {}),
      env,
      home,
      platform: deps.platform ?? process.platform,
      stateDir: deps.stateDir ?? join(home, ".vibe-dome"),
    }),
    deps.timeoutMs ?? HOOK_TIMEOUT_MS,
  );
  return decision.decision === "allow" ? "" : denyOutput(denialMessage(decision));
}

/** Edit, Write e NotebookEdit: só a autoproteção se aplica. */
function readEdit(tool: Obj, pluginRoot: string | undefined): CommandReading {
  const path = text(tool.file_path) || text(tool.notebook_path);
  const changed = [tool.content, tool.old_string, tool.new_string, tool.new_source].map(text);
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
      () => reject(new Error(`a verificação passou de ${Math.round(ms / 1000)} s`)),
      ms,
    );
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
