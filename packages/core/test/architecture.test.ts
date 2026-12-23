// Regra de dependência (docs/architecture.md): o core não importa nada de cli, hooks,
// benchmark ou de pacotes de terceiros, e não sabe qual agente o chamou.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(dir, entry.name))
      : entry.name.endsWith(".ts")
        ? [join(dir, entry.name)]
        : [],
  );
}

const IMPORT = /^\s*(?:import|export)\s[^;]*?from\s+"([^"]+)"/gm;

describe("arquitetura do core", () => {
  it("só importa node: e arquivos do próprio src", () => {
    const offenders: string[] = [];
    for (const file of files(SRC)) {
      for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
        const spec = match[1] as string;
        if (spec.startsWith("node:")) continue;
        const inside =
          spec.startsWith(".") && !relative(SRC, resolve(dirname(file), spec)).startsWith("..");
        if (!inside) offenders.push(`${relative(SRC, file)} → ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("não menciona agente nem hook no código", () => {
    const offenders = files(SRC).filter((file) =>
      /claude|PreToolUse|SessionStart/i.test(readFileSync(file, "utf8").replace(/\/\/.*$/gm, "")),
    );
    expect(offenders.map((f) => relative(SRC, f))).toEqual([]);
  });
});
