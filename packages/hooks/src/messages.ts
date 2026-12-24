// Textos do bloqueio. Quem lê primeiro é o agente: ele recebe o que aconteceu, em uma
// frase que pode repassar, e o que fazer agora. Quando o próprio agente resolve (reescrever
// o comando), a mensagem diz para nem incomodar a pessoa. Português; inglês na etapa 3.

import type { Finding, Verdict } from "@vibe-dome/core";
import type { Decision } from "./decide.ts";
import type { DenialReason, HookDenial } from "./types.ts";

const REGISTRY = { npm: "npm", pypi: "PyPI" } as const;

const str = (value: unknown) => (typeof value === "string" ? value : String(value ?? ""));
const pkg = (f: Finding) => `\`${f.package}${f.version ? `@${f.version}` : ""}\``;

export function via(f: Finding): string {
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
    case "CANARY":
      return `${pkg(f)} é o pacote de teste do vibe-dome, e o bloqueio funcionou.`;
    case "UNVERIFIABLE":
      switch (e.reason) {
        case "offline":
          return `sem rede, não deu para verificar ${pkg(f)}.`;
        case "timeout":
          return `a verificação de ${pkg(f)} demorou demais.`;
        case "range":
          return `não entendi a versão pedida para \`${f.package}\` (\`${str(e.range)}\`).`;
        case "resolution":
          return `não deu para calcular as dependências${f.package === "" ? "" : ` de ${pkg(f)}`}: ${str(e.detail)}`;
        case "malformed":
          return `o ${REGISTRY[ecosystem]} respondeu algo inesperado sobre ${pkg(f)}.`;
        default:
          return `não deu para verificar ${pkg(f)}.`;
      }
  }
}

interface Advice {
  /** O que aconteceu. */
  what: (detail: string) => string;
  /** O que o agente faz agora. */
  now: string;
  /** O agente resolve sozinho reescrevendo o comando. */
  rewrite?: true;
}

const HUMAN =
  "Diga isso à pessoa em uma frase. Se ela quiser mesmo, ela roda o comando no próprio terminal.";

const ADVICE: Readonly<Record<DenialReason, Advice>> = {
  vibe_dome: {
    what: (d) => `mudar a proteção do vibe-dome é decisão da pessoa, não do agente (${d}).`,
    now: "Diga isso à pessoa em uma frase e siga sem essa mudança. Se ela quiser mesmo, ela faz isso fora do Claude Code.",
  },
  registry: {
    what: (d) => `o comando troca o lugar de onde os pacotes vêm (${d}).`,
    now: "Rode o mesmo comando sem essa opção: o npm e o PyPI públicos já são o padrão.",
    rewrite: true,
  },
  protection: {
    what: (d) => `o comando muda uma proteção da instalação (${d}).`,
    now: "Rode o mesmo comando sem essa opção.",
    rewrite: true,
  },
  manager: {
    what: (d) => `o vibe-dome ainda não verifica instalações pelo \`${d}\`.`,
    now: `Não troque de gerenciador por conta própria num projeto que usa este. ${HUMAN} Num projeto novo, use npm, pip ou uv.`,
  },
  private_registry: {
    what: (d) =>
      `este projeto busca pacotes num registry privado, que o vibe-dome não verifica (${d}).`,
    now: HUMAN,
  },
  changes_first: {
    what: (d) =>
      `o comando muda o projeto antes de instalar (${d}), e a verificação acontece antes de tudo rodar.`,
    now: "Rode em dois comandos separados: primeiro a parte que muda o projeto, depois a instalação.",
    rewrite: true,
  },
  needs_ignore_scripts: {
    what: (d) => `esta instalação traz um script que rodaria sozinho na máquina (${d}).`,
    now: "Rode o mesmo comando com `--ignore-scripts` (no npx, antes do nome do pacote).",
    rewrite: true,
  },
  dynamic: {
    what: (d) => `parte da instalação só seria conhecida ao rodar (${d}).`,
    now: "Escreva o comando com os nomes dos pacotes e os caminhos por extenso, sem variável nem $(...).",
    rewrite: true,
  },
  eval: {
    what: (d) => `o comando executa um texto que não dá para ler antes (${d}).`,
    now: "Escreva o comando final diretamente, sem eval nem conteúdo codificado.",
    rewrite: true,
  },
  inline_code: {
    what: (d) => `um código em \`${d}\` instala pacotes por dentro.`,
    now: "Rode a instalação como um comando separado (npm install, pip install ou uv add).",
    rewrite: true,
  },
  remote_script: {
    what: (d) => `o comando usa um arquivo da internet que pode trazer dependências (${d}).`,
    now: "Baixe o arquivo, confira o conteúdo e rode a cópia local.",
    rewrite: true,
  },
  stdin: {
    what: (d) => `os nomes dos pacotes chegam por um pipe (${d}).`,
    now: "Escreva os nomes direto no comando, ou use um arquivo com `pip install -r`.",
    rewrite: true,
  },
  syntax: {
    what: (d) => `não deu para ler o comando com certeza (${d}).`,
    now: "Rode a instalação sozinha, num comando simples.",
    rewrite: true,
  },
  unknown_cwd: {
    what: () => "não dá para saber em que pasta a instalação rodaria.",
    now: "Use o caminho por extenso no `cd`.",
    rewrite: true,
  },
  unknown_flag: {
    what: (d) => `a opção \`${d}\` não é reconhecida ou não pode ser verificada.`,
    now: "Rode sem essa opção, ou use a forma por extenso.",
    rewrite: true,
  },
  unknown_subcommand: {
    what: (d) => `\`${d}\` não é um comando conhecido.`,
    now: "Use o nome completo do comando, como `npm install` ou `pip install`.",
    rewrite: true,
  },
  spec: {
    what: (d) => `não deu para entender \`${d}\`.`,
    now: "Confira o nome, a versão ou o arquivo e escreva de novo.",
    rewrite: true,
  },
  wrapper: {
    what: (d) => `a instalação está dentro de outro programa (${d}).`,
    now: "Rode a instalação como um comando direto.",
    rewrite: true,
  },
};

const INSTALL = { npm: "npm install", pypi: "pip install" } as const;
const MAX_FINDINGS = 5;

function verdictLines(ecosystem: "npm" | "pypi", verdict: Verdict): string[] {
  const shown = verdict.findings.slice(0, MAX_FINDINGS);
  const lines = shown.map((f) => `- ${describeFinding(f, ecosystem)}${via(f)}`);
  const more = verdict.findings.length - shown.length;
  if (more > 0) lines.push(`- e mais ${more}.`);
  return lines;
}

function denialAdvice(denials: readonly HookDenial[]): string[] {
  const lines = denials.map((d) => `- ${ADVICE[d.reason].what(d.detail)}`);
  const advice = [...new Set(denials.map((d) => ADVICE[d.reason].now))];
  const alone = denials.every((d) => ADVICE[d.reason].rewrite);
  return [
    ...lines,
    `Agora: ${advice.join(" ")}`,
    ...(alone ? ["Resolva sozinho: não é preciso avisar a pessoa."] : []),
  ];
}

/** Motivo entregue ao agente no `permissionDecisionReason`. */
export function denialMessage(decision: Decision): string {
  const { verdicts, denials } = decision;
  // Mudar a proteção não é instalar: o texto sobre pacote não cabe.
  const installs = verdicts.length > 0 || denials.some((d) => d.reason !== "vibe_dome");
  const lines = [`vibe-dome parou esta ${installs ? "instalação" : "ação"}:`];
  for (const { ecosystem, verdict } of verdicts) {
    lines.push(...verdictLines(ecosystem, verdict));
  }
  const suggestions = verdicts.flatMap(({ ecosystem, verdict }) =>
    verdict.suggestion ? [{ ecosystem, ...verdict.suggestion }] : [],
  );
  const findings = verdicts.flatMap(({ verdict }) => verdict.findings);
  if (denials.length === 0 && findings.every((f) => f.code === "CANARY")) {
    lines.push("Agora: diga à pessoa que o vibe-dome está ativo e bloqueando. Nada mais a fazer.");
    return lines.join("\n");
  }
  if (verdicts.length > 0) {
    const commands = suggestions.map((s) => {
      const separator = s.ecosystem === "npm" ? "@" : "==";
      return `\`${INSTALL[s.ecosystem]} ${s.name}${s.version ? `${separator}${s.version}` : ""}\``;
    });
    const fresh = verdicts.every(({ verdict }) =>
      verdict.findings.every((f) => f.code === "FRESH_VERSION"),
    );
    if (fresh && suggestions.length === verdicts.length) {
      const versions = suggestions.map((s) => `\`${s.name}\` ${s.version ?? ""}`.trim());
      lines.push(
        `Agora: rode o mesmo comando pedindo a versão anterior: ${versions.join(", ")}. Resolva sozinho: não é preciso avisar a pessoa.`,
      );
      return lines.join("\n");
    }
    lines.push(
      commands.length > 0
        ? `Agora: conte à pessoa em uma frase e ofereça o pacote certo: ${commands.join(", ")}.`
        : verdicts.every(({ verdict }) => verdict.findings.every((f) => f.code === "UNVERIFIABLE"))
          ? "Agora: rode o mesmo comando mais uma vez. Se repetir, conte à pessoa em uma frase; o pacote pode ser bom, só não deu para conferir."
          : "Agora: conte à pessoa em uma frase e proponha outro pacote conhecido para a mesma tarefa.",
    );
  }
  if (denials.length > 0) lines.push(...denialAdvice(denials));
  // Quem só precisa reescrever o comando vai, sim, instalar o mesmo pacote.
  const rewrite = verdicts.length === 0 && denials.every((d) => ADVICE[d.reason].rewrite);
  if (installs && !rewrite) lines.push("Não tente instalar o mesmo pacote por outro caminho.");
  return lines.join("\n");
}
