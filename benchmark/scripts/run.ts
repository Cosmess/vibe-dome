// Roda todos os casos de pacote pelo `check`, com e sem rede, e imprime a tabela.
// Sem rede de verdade: respostas gravadas e cenários sintéticos (benchmark/src).
// Sai com 1 se algum caso errar.
//
// Uso: pnpm benchmark

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type PackageCase, runPackageCase } from "../src/harness.ts";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "cases");
const cases = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as { kind: string })
  .filter((c): c is PackageCase => c.kind === "package");

const rows: string[][] = [["caso", "modo", "esperado", "obtido", "ms", ""]];
let failed = 0;
for (const c of cases) {
  for (const mode of ["online", "offline"] as const) {
    const run = await runPackageCase(c, mode);
    const expected = c.expected[mode];
    const got = run.verdict;
    const codes = [...new Set(got.findings.map((f) => f.code))].join(",");
    rows.push([
      c.id,
      mode === "online" ? "com rede" : "sem rede",
      `${expected.decision} ${(expected.codes ?? []).join(",")}`.trim(),
      `${got.decision} ${codes}`.trim(),
      run.ms.toFixed(1),
      run.problems.length === 0 ? "ok" : "ERRO",
    ]);
    if (run.problems.length > 0) {
      failed++;
      for (const problem of run.problems) console.error(`${c.id} (${mode}): ${problem}`);
    }
  }
}

const widths = rows[0]?.map((_, i) => Math.max(...rows.map((r) => (r[i] ?? "").length))) ?? [];
for (const [index, row] of rows.entries()) {
  console.log(
    row
      .map((cell, i) => cell.padEnd(widths[i] ?? 0))
      .join("  ")
      .trimEnd(),
  );
  if (index === 0) console.log(widths.map((w) => "-".repeat(w)).join("  "));
}
const total = rows.length - 1;
console.log(
  `\n${total - failed} de ${total} acertos (${cases.length} casos de pacote, com e sem rede).`,
);
process.exitCode = failed > 0 ? 1 : 0;
