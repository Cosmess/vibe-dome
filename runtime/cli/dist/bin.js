#!/usr/bin/env node
// Executável `vibe-dome`.
import { homedir } from "node:os";
import { detectLanguage, setLanguage } from "../../hooks/dist/index.js";
import { terminalAsk } from "./human.js";
import { run } from "./main.js";
setLanguage(detectLanguage({ env: process.env, home: homedir() }));
const ask = terminalAsk(process.stdin, process.stdout, process.env.CLAUDECODE);
process.exitCode = await run(process.argv.slice(2), {
    stdout: (text) => process.stdout.write(`${text}\n`),
    stderr: (text) => process.stderr.write(`${text}\n`),
    cwd: process.cwd(),
    ...(ask ? { ask } : {}),
});
//# sourceMappingURL=bin.js.map