// Textos para pessoas, montados a partir dos códigos e evidências do core.
// Sem jargão (SPEC, "Mensagem de bloqueio").

import type { CheckResult, ScanReport } from "@vibe-dome/core";
import { describeFinding, t, via } from "@vibe-dome/hooks";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const packages = (n: number) => t(plural(n, "pacote", "pacotes"), plural(n, "package", "packages"));
const offline = () =>
  t("Sem rede: só a lista local foi consultada.", "Offline: only the local list was used.");

export function formatCheck(result: CheckResult, ecosystem: "npm" | "pypi"): string {
  const lines: string[] = [];
  if (result.decision === "allow") {
    lines.push(
      t(
        `Liberado: ${plural(result.checked, "pacote verificado", "pacotes verificados")}.`,
        `Allowed: ${plural(result.checked, "package", "packages")} checked.`,
      ),
    );
    if (result.offline) lines.push(offline());
    if (result.scripts.run.length > 0) {
      const run = result.scripts.run.join(", ");
      lines.push(
        t(`Scripts de instalação que vão rodar: ${run}.`, `Install scripts that will run: ${run}.`),
      );
    }
    if (result.scripts.skipped.length > 0) {
      const off = result.scripts.skipped.join(", ");
      lines.push(
        t(`Scripts de instalação desligados: ${off}.`, `Install scripts turned off: ${off}.`),
      );
    }
    return lines.join("\n");
  }
  lines.push(t("Parei a instalação:", "Install stopped:"));
  for (const f of result.findings) lines.push(`- ${describeFinding(f, ecosystem)}${via(f)}`);
  if (result.suggestion) {
    const s = result.suggestion;
    const name = `\`${s.name}${s.version ? `@${s.version}` : ""}\``;
    lines.push(t(`Você quis dizer ${name}?`, `Did you mean ${name}?`));
  }
  return lines.join("\n");
}

export function formatScan(file: string, report: ScanReport, ecosystem: "npm" | "pypi"): string {
  const lines = [`${file}: ${packages(report.checked)}.`];
  if (report.offline) lines.push(offline());
  if (report.findings.length === 0) lines.push(t("Nenhum malware conhecido.", "No known malware."));
  for (const f of report.findings) lines.push(`- ${describeFinding(f, ecosystem)}${via(f)}`);
  if (report.vulnerabilities.length > 0) {
    const count = packages(report.vulnerabilities.length);
    lines.push(
      t(
        `Vulnerabilidades conhecidas (não bloqueiam): ${count}.`,
        `Known vulnerabilities (they do not block): ${count}.`,
      ),
    );
    for (const v of report.vulnerabilities)
      lines.push(`  ${v.package}@${v.version}: ${v.ids.join(", ")}`);
  }
  for (const u of report.unverified) {
    lines.push(`${t("Não verificado", "Not checked")} (${u.source}): ${u.package}@${u.version}`);
  }
  return lines.join("\n");
}
