// Textos para pessoas, montados a partir dos códigos e evidências do core.
// Sem jargão (SPEC, "Mensagem de bloqueio"). Português agora; inglês na etapa 3.

import type { CheckResult, Finding, ScanReport } from "@vibe-dome/core";

const REGISTRY = { npm: "npm", pypi: "PyPI" } as const;

const str = (value: unknown) => (typeof value === "string" ? value : String(value ?? ""));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pkg = (f: Finding) => `\`${f.package}${f.version ? `@${f.version}` : ""}\``;

function via(f: Finding): string {
  if (f.path.length <= 1) return "";
  return ` Entrou como dependência de ${f.path
    .slice(0, -1)
    .map((p) => `\`${p}\``)
    .join(" → ")}.`;
}

export function describeFinding(f: Finding, ecosystem: "npm" | "pypi"): string {
  const e = f.evidence;
  switch (f.code) {
    case "LOOKALIKE":
      return `${pkg(f)} parece uma imitação de \`${str(e.target)}\`.`;
    case "IMPORT_NAME":
      return `\`${f.package}\` é o nome usado no \`import\`, não o do pacote: o pacote certo é \`${str(e.target)}\`.`;
    case "NOT_FOUND":
      if (e.reason === "version") return `a versão ${f.version} de \`${f.package}\` não existe.`;
      if (e.reason === "unpublished")
        return `\`${f.package}\` foi retirado do ${REGISTRY[ecosystem]}.`;
      return `\`${f.package}\` não existe no ${REGISTRY[ecosystem]}.`;
    case "KNOWN_MALWARE":
      return `${pkg(f)} está marcado como malware (${str(e.ids)}).`;
    case "NEW_PACKAGE": {
      const usage =
        typeof e.weeklyDownloads === "number"
          ? `, com ${e.weeklyDownloads} downloads na semana`
          : "";
      return `${pkg(f)} foi criado há ${str(e.ageDays)} dias e quase ninguém usa${usage}.`;
    }
    case "FRESH_VERSION": {
      const mature =
        typeof e.mature === "string" ? ` Use a ${e.mature} ou espere 3 dias.` : " Espere 3 dias.";
      return `${pkg(f)} foi publicada há ${str(e.ageHours)} horas.${mature}`;
    }
    case "REMOVED_VERSION":
      return `a versão ${f.version} de \`${f.package}\` foi retirada pelo autor ou pelo registry.`;
    case "INSTALL_SCRIPT":
      return e.reason === "sdist-only"
        ? `${pkg(f)} só existe como código-fonte: instalar executaria o código de build dele.`
        : `o comando religa os scripts de instalação, e ${pkg(f)} tem um.`;
    case "UNTRUSTED_SOURCE":
      return `${pkg(f)} vem de ${e.source === "git" ? "um repositório git" : e.source === "file" ? "um arquivo local" : "uma URL"}, fora do ${REGISTRY[ecosystem]}.`;
    case "UNVERIFIABLE":
      switch (e.reason) {
        case "offline":
          return `sem rede, não deu para verificar ${pkg(f)}.`;
        case "timeout":
          return `a verificação de ${pkg(f)} demorou demais.`;
        case "range":
          return `não entendi a versão pedida para \`${f.package}\` (\`${str(e.range)}\`).`;
        case "resolution":
          return `não deu para calcular as dependências de ${pkg(f)}: ${str(e.detail)}`;
        case "malformed":
          return `o ${REGISTRY[ecosystem]} respondeu algo inesperado sobre ${pkg(f)}.`;
        default:
          return `não deu para verificar ${pkg(f)}.`;
      }
  }
}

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
