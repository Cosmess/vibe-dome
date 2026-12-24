// @vibe-dome/core: regras, clientes de npm, PyPI e OSV e base local.
// Não conhece agente, hook nem terminal (docs/architecture.md).
export { createLocalBase, defaultLocalBase, isMaliciousVersion, } from "./base/local-base.js";
export { check, checkTree, combine, treeSpec, } from "./check.js";
export { mapLimit } from "./clients/osv.js";
export { CANARY, Engine, RELEASABLE, } from "./engine.js";
export { DiskCache, MalformedResponseError, MemoryCache, NetworkError, } from "./http.js";
export { DEFAULT_LIMITS, maxDistanceFor } from "./limits.js";
export { canonicalName, editDistance, impostorAffix, skeleton, splitScope } from "./names.js";
export { defaultRunner, errorTail, ResolutionError, } from "./process.js";
export { parseRequirements, parseUvLock, readProject } from "./project.js";
export { exactVersion, rangeMatcher } from "./ranges.js";
export { resolveVersion } from "./resolve.js";
export { importName } from "./rules/import-name.js";
export { lookalike } from "./rules/lookalike.js";
export { scan } from "./scan.js";
export { defaultScriptsAllowlist, scriptsPlan } from "./scripts.js";
export { parseSpec, SpecError } from "./spec.js";
export { closestPopular } from "./suggest.js";
export { NPM_REGISTRY, npmLockKeys, parseNpmLock, resolveNpmTree, validNpmSpec, } from "./tree/npm.js";
export { PYPI_INDEX, parsePipReport, parseUvCompile, resolvePythonTree, uvLockKeys, validPythonSpec, } from "./tree/python.js";
export { newNodes, nodeKey } from "./tree/types.js";
export * from "./types.js";
export { compareVersions, versionMatchesToken } from "./versions.js";
//# sourceMappingURL=index.js.map