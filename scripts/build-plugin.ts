// Monta plugins/claude-code/runtime com o JavaScript compilado do core e do hooks e a
// base local. Sem empacotador: copia o dist e troca o import do core por um relativo.

import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const runtime = join(root, "plugins", "claude-code", "runtime");
const js = (path: string) => !/\.(?:d\.ts|map)$/.test(path);

rmSync(runtime, { recursive: true, force: true });
for (const name of ["core", "hooks"]) {
  cpSync(join(root, "packages", name, "dist"), join(runtime, name, "dist"), {
    recursive: true,
    filter: js,
  });
}
cpSync(join(root, "packages", "core", "data"), join(runtime, "core", "data"), { recursive: true });
writeFileSync(join(runtime, "package.json"), `${JSON.stringify({ type: "module" })}\n`);

const core = join(runtime, "core", "dist", "index.js");
const hooks = join(runtime, "hooks", "dist");
for (const file of readdirSync(hooks, { recursive: true, encoding: "utf8" })) {
  if (!file.endsWith(".js")) continue;
  const path = join(hooks, file);
  const target = relative(dirname(path), core).split(sep).join("/");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replaceAll('from "@vibe-dome/core"', `from "${target}"`),
  );
}
