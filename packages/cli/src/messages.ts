// Textos para pessoas, montados a partir dos códigos e evidências do core.
// Sem jargão (SPEC, "Mensagem de bloqueio"). Português agora; inglês na etapa 3.

import type { CheckResult, ScanReport } from "@vibe-dome/core";
import { describeFinding, via } from "@vibe-dome/hooks";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function formatCheck(result: CheckResult, ecosystem: "npm" | "pypi"): string {
  const lines: string[] = [];
  if (result.decision === "allow") {
    lines.push(
      `Liberado: ${result.checked} ${result.checked === 1 ? "pacote verificado" : "pacotes verificados"}.`,
    );
    if (result.offline) lines.push("Sem rede: só a lista local foi consultada.");
    if (result.scripts.run.length > 0) {
      lines.push(`Scripts de instalação que vão rodar: ${result.scripts.run.join(", ")}.`);
    }
    if (result.scripts.skipped.length > 0) {
      lines.push(`Scripts de instalação desligados: ${result.scripts.skipped.join(", ")}.`);
    }
    return lines.join("\n");
  }
  lines.push("Parei a instalação:");
  for (const f of result.findings) lines.push(`- ${describeFinding(f, ecosystem)}${via(f)}`);
  if (result.suggestion) {
    const s = result.suggestion;
    lines.push(`Você quis dizer \`${s.name}${s.version ? `@${s.version}` : ""}\`?`);
  }
  return lines.join("\n");
}

export function formatScan(file: string, report: ScanReport, ecosystem: "npm" | "pypi"): string {
  const lines = [`${file}: ${plural(report.checked, "pacote", "pacotes")}.`];
  if (report.offline) lines.push("Sem rede: só a lista local foi consultada.");
  if (report.findings.length === 0) lines.push("Nenhum malware conhecido.");
  for (const f of report.findings) lines.push(`- ${describeFinding(f, ecosystem)}${via(f)}`);
  if (report.vulnerabilities.length > 0) {
    lines.push(
      `Vulnerabilidades conhecidas (não bloqueiam): ${plural(report.vulnerabilities.length, "pacote", "pacotes")}.`,
    );
    for (const v of report.vulnerabilities)
      lines.push(`  ${v.package}@${v.version}: ${v.ids.join(", ")}`);
  }
  for (const u of report.unverified) {
    lines.push(`Não verificado (${u.source}): ${u.package}@${u.version}`);
  }
  return lines.join("\n");
}
