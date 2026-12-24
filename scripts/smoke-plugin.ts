// Roda os hooks do plugin montado como o Claude Code roda, lendo o hooks.json. Não usa
// rede: os comandos são decididos pelo leitor. Rode depois de `pnpm build:plugin`.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "plugins", "claude-code");
const windows = process.platform === "win32";

interface Hook {
  command: string;
  args?: string[];
}
const config = JSON.parse(readFileSync(join(root, "hooks", "hooks.json"), "utf8")) as {
  hooks: { PreToolUse: { matcher: string; hooks: Hook[] }[] };
};

const home = mkdtempSync(join(tmpdir(), "vibe-dome-smoke-"));
/** PATH sem Node, mas com o que os lançadores usam. */
const withoutNode = (process.env.PATH ?? "")
  .split(delimiter)
  .filter((dir) => (windows ? /\\(?:System32|usr\\bin|WindowsPowerShell)/i : /^\/bin$/).test(dir))
  .join(delimiter);

function run(tool: string, input: object, path?: string): string {
  const entry = config.hooks.PreToolUse.find((h) => new RegExp(`^(?:${h.matcher})$`).test(tool));
  const hook = entry?.hooks[0];
  if (!hook) throw new Error(`nenhum hook para ${tool}`);
  const fill = (text: string) => text.replaceAll("$" + "{CLAUDE_PLUGIN_ROOT}", root);
  const env = {
    ...process.env,
    CLAUDE_PLUGIN_ROOT: root,
    HOME: home,
    USERPROFILE: home,
    ...(path === undefined ? {} : { PATH: path, Path: path }),
  };
  const [command, args] = hook.args
    ? [fill(hook.command), hook.args.map(fill)]
    : ["sh", ["-c", hook.command]];
  const result = spawnSync(command, args, {
    input: JSON.stringify({ cwd: home, tool_name: tool, tool_input: input }),
    encoding: "utf8",
    env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${tool}: saiu com ${result.status}: ${result.stderr}`);
  return result.stdout;
}

let failures = 0;
function expect(name: string, output: string, text: string | null): void {
  let reason: string | null = null;
  if (output !== "") reason = JSON.parse(output).hookSpecificOutput.permissionDecisionReason;
  const ok = text === null ? reason === null : (reason?.includes(text) ?? false);
  if (!ok) failures++;
  console.log(`${ok ? "ok   " : "FALHA"} ${name}${ok ? "" : `: ${output || "(sem saída)"}`}`);
}

const shells = windows ? ["Bash", "PowerShell"] : ["Bash"];
for (const tool of shells) {
  expect(`${tool}: ls passa`, run(tool, { command: "ls" }), null);
  expect(
    `${tool}: pnpm é negado, com acentos`,
    run(tool, { command: 'echo "ação"; pnpm add axios' }),
    "ainda não verifica instalações",
  );
}
const own = join(home, ".vibe-dome", "x.json");
expect("Write: estado do vibe-dome", run("Write", { file_path: own, content: "" }), "proteção");
expect("Write: arquivo comum", run("Write", { file_path: join(home, "a.ts"), content: "" }), null);

if (withoutNode !== "") {
  // No POSIX, /bin pode não ter `grep` (macOS): uma pasta só com ele resolve.
  const path = windows ? withoutNode : `${withoutNode}${delimiter}/usr/bin`;
  const hasNode = !windows && spawnSync("sh", ["-c", "command -v node"], { env: { PATH: path } });
  if (hasNode && hasNode.status === 0) console.log("pulado: há Node em /usr/bin");
  else {
    for (const tool of shells) {
      const command = "npm install axios";
      expect(`${tool} sem Node: ls passa`, run(tool, { command: "ls" }, path), null);
      expect(`${tool} sem Node: instalação`, run(tool, { command }, path), "instale o Node");
    }
  }
}
rmSync(home, { recursive: true, force: true });
if (failures > 0) process.exitCode = 1;
