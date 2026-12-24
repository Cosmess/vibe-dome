// @vibe-dome/hooks: leitor de comandos de shell, decisão, textos e adaptador do Claude Code.

export { type HookDeps, preToolUse } from "./claude-code/pre-tool-use.ts";
export { type DecideContext, type Decision, decide } from "./decide.ts";
export { denialMessage, describeFinding, via } from "./messages.ts";
export { programName, type ReadOptions, readCommand } from "./reader.ts";
export {
  type CommandReading,
  type DenialReason,
  HOOK_REASON_CODES,
  type HookDenial,
  type HookReasonCode,
  type InstallRequest,
} from "./types.ts";
