// @vibe-dome/cli: `check` e `scan` (etapa 1). A etapa 2 traz `allow`, `doctor`,
// `remove` e o `init` opcional. Ver docs/SPEC.md, seção "CLI".

export { type Args, parseArgs, UsageError } from "./args.ts";
export { type Deps, EXIT, type Io, run } from "./main.ts";
export { describeFinding, formatCheck, formatScan } from "./messages.ts";
