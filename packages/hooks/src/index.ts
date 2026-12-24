// @vibe-dome/hooks: leitor de comandos de shell. O adaptador do Claude Code vem a seguir.

export { programName, type ReadOptions, readCommand } from "./reader.ts";
export {
  type CommandReading,
  type DenialReason,
  HOOK_REASON_CODES,
  type HookDenial,
  type HookReasonCode,
  type InstallRequest,
} from "./types.ts";
