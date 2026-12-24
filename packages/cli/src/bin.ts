#!/usr/bin/env node
// Executável `vibe-dome`.

import { terminalAsk } from "./human.ts";
import { run } from "./main.ts";

const ask = terminalAsk(process.stdin, process.stdout, process.env.CLAUDECODE);

process.exitCode = await run(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(`${text}\n`),
  stderr: (text) => process.stderr.write(`${text}\n`),
  cwd: process.cwd(),
  ...(ask ? { ask } : {}),
});
