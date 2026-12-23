// Critério da etapa 1: o `check` acerta todos os casos de pacote, com e sem rede.
// Os casos de comando são do hook (etapa 2).

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { type PackageCase, runPackageCase } from "../src/harness.ts";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "cases");
const cases = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as { kind: string })
  .filter((c): c is PackageCase => c.kind === "package");

describe("check contra os casos de pacote", () => {
  it("há casos de pacote", () => {
    expect(cases.length).toBeGreaterThanOrEqual(20);
  });

  for (const c of cases) {
    for (const mode of ["online", "offline"] as const) {
      it(`${c.id} (${mode === "online" ? "com rede" : "sem rede"})`, async () => {
        const run = await runPackageCase(c, mode);
        expect(run.problems).toEqual([]);
      });
    }
  }

  it("o caminho do malware de terceiro nível tem os três nomes", async () => {
    const c = cases.find((x) => x.id === "synthetic-npm-malicious-third-level") as PackageCase;
    const run = await runPackageCase(c, "online");
    const finding = run.verdict.findings.find(
      (f) => f.code === "KNOWN_MALWARE" && f.package === "vd-synthetic-evil",
    );
    expect(finding?.path).toEqual(["vd-synthetic-top", "vd-synthetic-mid", "vd-synthetic-evil"]);
  });
});
