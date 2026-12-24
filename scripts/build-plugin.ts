// Monta o plugin em plugins/claude-code: o JavaScript compilado do core, do hooks e da
// CLI, a base local, o agente e a skill. Sem empacotador: copia o dist e troca os imports
// dos pacotes internos por relativos.

import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { writeClaudeCode } from "../agent/build.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const plugin = join(root, "plugins", "claude-code");
const runtime = join(plugin, "runtime");
const js = (path: string) => !/\.(?:d\.ts|map)$/.test(path);

for (const generated of ["runtime", "agents", "skills"]) {
  rmSync(join(plugin, generated), { recursive: true, force: true });
}
for (const name of ["core", "hooks", "cli"]) {
  cpSync(join(root, "packages", name, "dist"), join(runtime, name, "dist"), {
    recursive: true,
    filter: js,
  });
}
cpSync(join(root, "packages", "core", "data"), join(runtime, "core", "data"), { recursive: true });
const manifest = readFileSync(join(plugin, ".claude-plugin", "plugin.json"), "utf8");
const { version } = JSON.parse(manifest) as { version: string };
for (const dir of [runtime, join(runtime, "cli")]) {
  writeFileSync(join(dir, "package.json"), `${JSON.stringify({ type: "module", version })}\n`);
}

for (const file of readdirSync(runtime, { recursive: true, encoding: "utf8" })) {
  if (!file.endsWith(".js")) continue;
  const path = join(runtime, file);
  const text = readFileSync(path, "utf8").replace(
    /from "@vibe-dome\/(core|hooks)"/g,
    (_, name: string) => {
      const target = join(runtime, name, "dist", "index.js");
      return `from "${relative(dirname(path), target).split(sep).join("/")}"`;
    },
  );
  writeFileSync(path, text);
}
writeClaudeCode(plugin);
for (const file of ["LICENSE", "NOTICE", "README.md"]) cpSync(join(root, file), join(plugin, file));
