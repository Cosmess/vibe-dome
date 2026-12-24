#!/usr/bin/env node
// Executável `vibe-dome`.

import { homedir } from "node:os";
import { detectLanguage, setLanguage } from "@vibe-dome/hooks";
import { terminalAsk } from "./human.ts";
import { run } from "./main.ts";

setLanguage(detectLanguage({ env: process.env, home: homedir() }));

const ask = terminalAsk(process.stdin, process.stdout, process.env.CLAUDECODE);

process.exitCode = await run(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(`${text}\n`),
  stderr: (text) => process.stderr.write(`${text}\n`),
  cwd: process.cwd(),
  ...(ask ? { ask } : {}),
});
