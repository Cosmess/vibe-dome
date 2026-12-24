// Chama o hook como o Claude Code chama, com as respostas gravadas no lugar da rede e uma
// árvore pronta no lugar de npm, pip e uv.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultLocalBase, Engine, MemoryCache, type TreeNode } from "@vibe-dome/core";
import { fakeFetch, OSV_QUERY, type Reply, replyKey } from "../../../benchmark/src/fake-fetch.ts";
import { NO_VULNS, NOW } from "../../../benchmark/src/scenarios.ts";
import { type HookDeps, preToolUse } from "../src/claude-code/pre-tool-use.ts";

const FIXTURES = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "benchmark",
  "fixtures",
);

const recorded: [string, Reply][] = readdirSync(FIXTURES, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(FIXTURES, f), "utf8")))
  .map((f) => [replyKey(f.method, f.url, f.requestBody), { status: f.status, body: f.body }]);

const base = defaultLocalBase();
const dirs: string[] = [];

export function cleanup(): void {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** Pasta temporária com estes arquivos. */
export function project(files: Record<string, string | object> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "vibe-dome-hook-"));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(
      join(dir, name),
      typeof content === "string" ? content : JSON.stringify(content, null, 2),
    );
  }
  return dir;
}

/** OSV sem registros para estas versões, para nós de árvore e lockfile. */
export const clean = (
  ecosystem: "npm" | "PyPI",
  packages: Record<string, string>,
): [string, Reply][] =>
  Object.entries(packages).map(([name, version]) => [
    replyKey("POST", OSV_QUERY, { package: { name, ecosystem }, version }),
    NO_VULNS,
  ]);

export interface HookRun {
  decision: "allow" | "deny";
  reason: string;
  /** Pedidos à rede que não estavam gravados. */
  misses: string[];
  /** Quantas vezes a árvore foi resolvida. */
  resolved: number;
}

export interface HookRunOptions extends HookDeps {
  tool?: string;
  replies?: [string, Reply][];
  nodes?: TreeNode[];
  offline?: boolean;
}

/** `input` é o comando, ou o tool_input inteiro. */
export async function hook(
  input: string | Record<string, unknown>,
  cwd: string,
  options: HookRunOptions = {},
): Promise<HookRun> {
  const { tool = "Bash", replies = [], nodes = [], offline = false, ...deps } = options;
  const misses: string[] = [];
  let resolved = 0;
  const home = deps.home ?? project();
  const output = await preToolUse(
    JSON.stringify({
      session_id: "s",
      hook_event_name: "PreToolUse",
      cwd,
      tool_name: tool,
      tool_input: typeof input === "string" ? { command: input } : input,
    }),
    {
      engine: new Engine({
        fetch: fakeFetch(new Map(offline ? [] : [...recorded, ...replies]), misses),
        cache: new MemoryCache(),
        base,
        now: () => NOW,
        offline,
      }),
      resolver: async () => {
        resolved++;
        return { nodes, previous: new Set() };
      },
      runner: async () => {
        throw new Error("o teste não roda programa");
      },
      env: {},
      home,
      ...deps,
    },
  );
  if (output === "") return { decision: "allow", reason: "", misses, resolved };
  const { hookSpecificOutput: out } = JSON.parse(output);
  return {
    decision: out.permissionDecision,
    reason: out.permissionDecisionReason,
    misses,
    resolved,
  };
}
