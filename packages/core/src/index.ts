// @vibe-dome/core: regras, clientes de npm, PyPI e OSV e base local.
// Não conhece agente, hook nem terminal (docs/architecture.md).

export {
  createLocalBase,
  defaultLocalBase,
  type ImportNameEntry,
  isMaliciousVersion,
  type LocalBase,
  type LocalBaseData,
  type MaliciousMatch,
  type PopularEntry,
  type PopularIndex,
} from "./base/local-base.ts";
export { DEFAULT_LIMITS, type Limits, maxDistanceFor } from "./limits.ts";
export { canonicalName, editDistance, impostorAffix, skeleton, splitScope } from "./names.ts";
export { importName } from "./rules/import-name.ts";
export { lookalike } from "./rules/lookalike.ts";
export * from "./types.ts";
export { compareVersions, versionMatchesToken } from "./versions.ts";
