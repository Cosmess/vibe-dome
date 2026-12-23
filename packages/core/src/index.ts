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
export { Engine, type EngineOptions, type EvaluateOptions } from "./engine.ts";
export {
  type Cache,
  DiskCache,
  type FetchLike,
  MalformedResponseError,
  MemoryCache,
  NetworkError,
} from "./http.ts";
export { DEFAULT_LIMITS, type Limits, maxDistanceFor } from "./limits.ts";
export type { PackageMetadata, VersionInfo, Vulnerability } from "./metadata.ts";
export { canonicalName, editDistance, impostorAffix, skeleton, splitScope } from "./names.ts";
export { exactVersion, rangeMatcher } from "./ranges.ts";
export { type Resolution, resolveVersion } from "./resolve.ts";
export { importName } from "./rules/import-name.ts";
export { lookalike } from "./rules/lookalike.ts";
export { closestPopular } from "./suggest.ts";
export * from "./types.ts";
export { compareVersions, versionMatchesToken } from "./versions.ts";
