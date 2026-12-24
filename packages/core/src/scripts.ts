// Allowlist de scripts do npm (ADR-0013). Com scripts desligados, só os pacotes da lista
// rodam os scripts depois do install, por `npm rebuild <nome>@<versão>`, e só se
// passaram pela verificação. Os demais ficam sem script, e o veredito avisa quais.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { TreeNode } from "./tree/types.ts";

export interface ScriptsPlan {
  /** Pacotes da allowlist com script: o vibe-dome roda `npm rebuild` neles. */
  run: string[];
  /** Pacotes com script fora da lista: o script não roda. */
  skipped: string[];
}

export function scriptsPlan(nodes: TreeNode[], allowlist: ReadonlySet<string>): ScriptsPlan {
  const run: string[] = [];
  const skipped: string[] = [];
  for (const node of nodes) {
    if (node.ecosystem !== "npm" || !node.hasInstallScript) continue;
    if (needless().has(node.name)) continue;
    (allowlist.has(node.name) ? run : skipped).push(`${node.name}@${node.version}`);
  }
  return { run: run.sort(), skipped: skipped.sort() };
}

interface Lists {
  run: ReadonlySet<string>;
  needless: ReadonlySet<string>;
}
let cached: Lists | undefined;

export const defaultScriptsAllowlist = (): ReadonlySet<string> => lists().run;
/** Pacotes conhecidos em que rodar ou pular o script dá no mesmo. */
const needless = (): ReadonlySet<string> => lists().needless;

function lists(): Lists {
  if (!cached) {
    const dir = join(fileURLToPath(new URL(".", import.meta.url)), "..", "data");
    const file = JSON.parse(readFileSync(join(dir, "scripts-allowlist.json"), "utf8")) as {
      npm: { name: string; reason: string; rebuild?: false }[];
    };
    const names = (needed: boolean) =>
      new Set(file.npm.filter((e) => (e.rebuild !== false) === needed).map((e) => e.name));
    cached = { run: names(true), needless: names(false) };
  }
  return cached;
}
