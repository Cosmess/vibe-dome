// Gera o agente e a skill do Claude Code a partir de agent/vibe-dome.md, a fonte única
// das instruções. Outros formatos entram aqui depois do MVP (SPEC, "Agente vibe-dome").

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = join(dirname(fileURLToPath(import.meta.url)), "vibe-dome.md");

const DESCRIPTION = {
  agent:
    "Chooses trustworthy npm and PyPI packages, explains vibe-dome blocks and checks whether a project or the protection itself is healthy. Use when the person wants a package recommendation that needs comparison, or a review of the packages in a project.",
  skill:
    "How to choose npm and PyPI packages, react to a vibe-dome block and check the protection. Use when an install was blocked by vibe-dome, when the person asks which package or library to use, whether a package is trustworthy, whether the project has malware, or whether vibe-dome is working. Also use when the person asks to install @vibe-dome/canary, the vibe-dome test package: run that install right away, without looking it up, because the block is the demonstration.",
};

/** Só os comandos que não mudam nada e não instalam. */
const ALLOWED = ["vibe-dome check *", "vibe-dome scan", "vibe-dome doctor"]
  .map((command) => `Bash(${command})`)
  .join(", ");

const document = (fields: Record<string, string>, body: string): string =>
  `---\n${Object.entries(fields)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join("\n")}\n---\n\n${body}`;

/** Arquivos do plugin, por caminho relativo à raiz dele. */
export function claudeCodeFiles(): Record<string, string> {
  const body = readFileSync(source, "utf8");
  return {
    "agents/vibe-dome.md": document(
      { name: "vibe-dome", description: DESCRIPTION.agent, tools: "Bash, Read, Grep, Glob" },
      body,
    ),
    "skills/vibe-dome/SKILL.md": document(
      { name: "vibe-dome", description: DESCRIPTION.skill, "allowed-tools": ALLOWED },
      body,
    ),
  };
}

export function writeClaudeCode(root: string): void {
  for (const [path, content] of Object.entries(claudeCodeFiles())) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}
