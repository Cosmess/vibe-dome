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
export {
  type CheckOptions,
  type CheckResult,
  check,
  checkTree,
  combine,
  type TreeResolver,
  treeSpec,
} from "./check.ts";
export { mapLimit, type OsvQuery } from "./clients/osv.ts";
export {
  type Assessment,
  CANARY,
  Engine,
  type EngineOptions,
  type EvaluateOptions,
  type Exceptions,
  RELEASABLE,
} from "./engine.ts";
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
export {
  defaultRunner,
  errorTail,
  ResolutionError,
  type Runner,
  type RunResult,
} from "./process.ts";
export { type ProjectTree, parseRequirements, parseUvLock, readProject } from "./project.ts";
export { exactVersion, rangeMatcher } from "./ranges.ts";
export { type Resolution, resolveVersion } from "./resolve.ts";
export { importName } from "./rules/import-name.ts";
export { lookalike } from "./rules/lookalike.ts";
export { type ScanReport, type ScanVulnerability, scan } from "./scan.ts";
export { defaultScriptsAllowlist, type ScriptsPlan, scriptsPlan } from "./scripts.ts";
export { parseSpec, SpecError } from "./spec.ts";
export { closestPopular } from "./suggest.ts";
export {
  NPM_REGISTRY,
  type NpmTreeOptions,
  npmLockKeys,
  parseNpmLock,
  type ResolvedTree,
  resolveNpmTree,
  validNpmSpec,
} from "./tree/npm.ts";
export {
  PYPI_INDEX,
  type PythonTreeOptions,
  parsePipReport,
  parseUvCompile,
  resolvePythonTree,
  uvLockKeys,
  validPythonSpec,
} from "./tree/python.ts";
export { newNodes, nodeKey, type TreeNode, type TreeSpec } from "./tree/types.ts";
export * from "./types.ts";
export { compareVersions, versionMatchesToken } from "./versions.ts";
