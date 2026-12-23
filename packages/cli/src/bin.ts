#!/usr/bin/env node
// Executável `vibe-dome`.

import { run } from "./main.ts";

process.exitCode = await run(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(`${text}\n`),
  stderr: (text) => process.stderr.write(`${text}\n`),
  cwd: process.cwd(),
});
