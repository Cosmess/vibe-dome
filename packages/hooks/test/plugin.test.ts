import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { claudeCodeFiles } from "../../../agent/build.ts";
import { readCommand } from "../src/reader.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const files = claudeCodeFiles();
const json = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));

describe("instruções do agente", () => {
  it("agente e skill têm o mesmo corpo, e o agente não edita arquivos", () => {
    const [agent, skill] = Object.values(files).map((text) => text.split("\n---\n"));
    expect(agent?.[1]).toBe(skill?.[1]);
    expect(agent?.[0]).toContain('\ntools: "Bash, Read, Grep, Glob"');
  });

  it("só libera de antemão comandos que o hook deixa o agente rodar", () => {
    const allowed = /allowed-tools: "(.*)"/.exec(files["skills/vibe-dome/SKILL.md"] ?? "")?.[1];
    const commands = [...(allowed ?? "").matchAll(/Bash\(([^)]*)\)/g)].map((m) => m[1] as string);
    expect(commands).toHaveLength(3);
    for (const command of commands) {
      expect(command).toMatch(/^vibe-dome (?:check \*|scan|doctor)$/);
      const read = readCommand(command.replace("*", "npm axios"), {
        shell: "bash",
        cwd: "/p",
        home: "/h",
      });
      expect(read).toEqual({ installs: [], denials: [] });
    }
  });
});

describe("marketplace", () => {
  it("aponta para o plugin com o mesmo nome e sem fixar versão", () => {
    const [entry] = json(".claude-plugin/marketplace.json").plugins;
    const manifest = json("plugins/claude-code/.claude-plugin/plugin.json");
    expect(entry.name).toBe(manifest.name);
    expect(entry.version).toBeUndefined();
    // Fonte `github` pode clonar por SSH, e quem não tem chave não consegue instalar.
    expect(entry.source.source).toBe("url");
    expect(entry.source.url).toMatch(/^https:\/\//);
  });
});
