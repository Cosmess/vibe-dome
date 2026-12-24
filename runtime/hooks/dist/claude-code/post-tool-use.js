// PostToolUse e PostToolUseFailure: depois de um comando, roda os scripts da allowlist
// das instalações que terminaram. Aqui nada bloqueia; o agente só recebe o que importa.
import { homedir } from "node:os";
import { join } from "node:path";
import { defaultRunner } from "../../../core/dist/index.js";
import { runPending } from "../rebuild.js";
export async function postToolUse(input, deps = {}) {
    const notes = await runPending(deps.stateDir ?? join(homedir(), ".vibe-dome"), deps.runner ?? defaultRunner);
    if (notes.length === 0)
        return "";
    const event = JSON.parse(input.replace(/^\uFEFF/, ""));
    return JSON.stringify({
        hookSpecificOutput: {
            hookEventName: event.hook_event_name ?? "PostToolUse",
            additionalContext: notes.map((note) => `vibe-dome: ${note}`).join("\n"),
        },
    });
}
//# sourceMappingURL=post-tool-use.js.map