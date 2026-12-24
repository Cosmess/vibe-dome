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
    (allowlist.has(node.name) ? run : skipped).push(`${node.name}@${node.version}`);
  }
  return { run: run.sort(), skipped: skipped.sort() };
}

let cached: ReadonlySet<string> | undefined;

export function defaultScriptsAllowlist(): ReadonlySet<string> {
  if (!cached) {
    const dir = join(fileURLToPath(new URL(".", import.meta.url)), "..", "data");
    const file = JSON.parse(readFileSync(join(dir, "scripts-allowlist.json"), "utf8")) as {
      npm: { name: string; reason: string }[];
    };
    cached = new Set(file.npm.map((entry) => entry.name));
  }
  return cached;
}
