// @vibe-dome/hooks: leitor de comandos de shell, decisão, textos e adaptador do Claude Code.

export { postToolUse } from "./claude-code/post-tool-use.ts";
export { type HookDeps, preToolUse } from "./claude-code/pre-tool-use.ts";
export { type SessionDeps, sessionStart } from "./claude-code/session-start.ts";
export { type DecideContext, type Decision, decide } from "./decide.ts";
export {
  addException,
  type Exception,
  exceptionsFrom,
  readExceptions,
} from "./exceptions.ts";
export { detectLanguage, formatDate, type Language, setLanguage, t } from "./language.ts";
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
