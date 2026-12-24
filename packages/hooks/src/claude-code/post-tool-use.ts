// PostToolUse e PostToolUseFailure: depois de um comando, roda os scripts da allowlist
// das instalações que terminaram. Aqui nada bloqueia; o agente só recebe o que importa.

import { homedir } from "node:os";
import { join } from "node:path";
import { defaultRunner, type Runner } from "@vibe-dome/core";
import { runPending } from "../rebuild.ts";

export async function postToolUse(
  input: string,
  deps: { stateDir?: string; runner?: Runner } = {},
): Promise<string> {
  const notes = await runPending(
    deps.stateDir ?? join(homedir(), ".vibe-dome"),
    deps.runner ?? defaultRunner,
  );
  if (notes.length === 0) return "";
  const event = JSON.parse(input.replace(/^\uFEFF/, "")) as { hook_event_name?: string };
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: event.hook_event_name ?? "PostToolUse",
      additionalContext: notes.map((note) => `vibe-dome: ${note}`).join("\n"),
    },
  });
}
