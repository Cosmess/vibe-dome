// @vibe-dome/cli: `check`, `scan`, `allow`, `doctor` e `remove`. Ver docs/SPEC.md, seção "CLI".

export { type Args, parseArgs, UsageError } from "./args.ts";
export { type Deps, EXIT, type Io, run } from "./main.ts";
export { formatCheck, formatScan } from "./messages.ts";
