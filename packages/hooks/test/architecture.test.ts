// Regra de dependência (docs/architecture.md): o hooks só importa node:, o core e arquivos
// do próprio src. Nenhuma dependência de terceiros (ADR-0017).

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const IMPORT = /^\s*(?:import|export)\s[^;]*?from\s+"([^"]+)"/gm;

it("só importa node:, o core e arquivos do próprio src", () => {
  const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) =>
    f.endsWith(".ts"),
  );
  const offenders: string[] = [];
  for (const file of files) {
    for (const match of readFileSync(join(SRC, file), "utf8").matchAll(IMPORT)) {
      const spec = match[1] as string;
      const inside =
        spec.startsWith(".") &&
        !relative(SRC, resolve(dirname(join(SRC, file)), spec)).startsWith("..");
      if (!spec.startsWith("node:") && spec !== "@vibe-dome/core" && !inside) {
        offenders.push(`${file} → ${spec}`);
      }
    }
  }
  expect(files.length).toBeGreaterThan(0);
  expect(offenders).toEqual([]);
});
