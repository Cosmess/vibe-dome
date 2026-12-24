// Os casos de comando do benchmark. O que o hook decide sozinho é conferido pelo código da
// negação; no resto, o teste confere que o pedido certo chega ao core. O veredito do
// core sobre esse pedido já é coberto pelos casos de pacote.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { type BenchmarkCase, loadJsonFiles } from "../../../benchmark/src/cases.ts";
import { HOOK_REASON_CODES } from "../src/index.ts";
import { read, summary } from "./helpers.ts";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "benchmark", "cases");
const commands = loadJsonFiles(dir)
  .map((c) => c.value as BenchmarkCase)
  .filter((c) => c.kind === "command");

/** Pedido que precisa chegar ao core nos casos que o hook não decide sozinho. */
const TO_CORE: Record<string, string[]> = {
  "command-chained-install": ["npm:axxios", "projeto"],
  "command-windows-npm-cmd": ["npm:axxios", "projeto"],
  "command-reenable-scripts": ["npm:axios", "projeto", "scripts"],
};

describe("casos de comando do benchmark", () => {
  it("são os 12 da etapa 0, ou mais", () => {
    expect(commands.length).toBeGreaterThanOrEqual(12);
  });

  it.each(commands.map((c) => [c.id, c] as const))("%s", (id, c) => {
    const reading = read(c.command, {
      shell: c.shell,
      platform: c.shell === "powershell" ? "win32" : "linux",
    });
    const { decision, codes } = c.expected.online;
    if (decision === "allow") {
      expect(summary(reading)).toEqual([]);
      return;
    }
    const own = codes.filter((code) => (HOOK_REASON_CODES as readonly string[]).includes(code));
    if (own.length > 0) {
      expect(reading.denials.map((d) => d.code)).toEqual(expect.arrayContaining(own));
    } else {
      expect(summary(reading)).toEqual(TO_CORE[id]);
    }
  });
});
