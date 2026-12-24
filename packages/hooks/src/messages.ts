// Textos do bloqueio. Quem lê primeiro é o agente: ele recebe o que aconteceu, em uma
// frase que pode repassar, e o que fazer agora. Quando o próprio agente resolve (reescrever
// o comando), a mensagem diz para nem incomodar a pessoa.

import type { Finding, Verdict } from "@vibe-dome/core";
import type { Decision } from "./decide.ts";
import { t } from "./language.ts";
import type { DenialReason, HookDenial } from "./types.ts";

const REGISTRY = { npm: "npm", pypi: "PyPI" } as const;

const str = (value: unknown) => (typeof value === "string" ? value : String(value ?? ""));
const pkg = (f: Finding) => `\`${f.package}${f.version ? `@${f.version}` : ""}\``;

export function via(f: Finding): string {
  if (f.path.length <= 1) return "";
  const path = f.path
    .slice(0, -1)
    .map((p) => `\`${p}\``)
    .join(" → ");
  return t(` Entrou como dependência de ${path}.`, ` It came in as a dependency of ${path}.`);
}

export function describeFinding(f: Finding, ecosystem: "npm" | "pypi"): string {
  const e = f.evidence;
  const registry = REGISTRY[ecosystem];
  switch (f.code) {
    case "LOOKALIKE":
      return t(
        `${pkg(f)} parece uma imitação de \`${str(e.target)}\`.`,
        `${pkg(f)} looks like an imitation of \`${str(e.target)}\`.`,
      );
    case "IMPORT_NAME":
      return t(
        `\`${f.package}\` é o nome usado no \`import\`, não o do pacote: o pacote certo é \`${str(e.target)}\`.`,
        `\`${f.package}\` is the name used in \`import\`, not the package name: the right package is \`${str(e.target)}\`.`,
      );
    case "NOT_FOUND":
      if (e.reason === "version")
        return t(
          `a versão ${f.version} de \`${f.package}\` não existe.`,
          `version ${f.version} of \`${f.package}\` does not exist.`,
        );
      if (e.reason === "unpublished")
        return t(
          `\`${f.package}\` foi retirado do ${registry}.`,
          `\`${f.package}\` was removed from ${registry}.`,
        );
      return t(
        `\`${f.package}\` não existe no ${registry}.`,
        `\`${f.package}\` does not exist on ${registry}.`,
      );
    case "KNOWN_MALWARE":
      return t(
        `${pkg(f)} está marcado como malware (${str(e.ids)}).`,
        `${pkg(f)} is flagged as malware (${str(e.ids)}).`,
      );
    case "NEW_PACKAGE": {
      const weekly = typeof e.weeklyDownloads === "number" ? e.weeklyDownloads : undefined;
      return t(
        `${pkg(f)} foi criado há ${str(e.ageDays)} dias e quase ninguém usa${weekly === undefined ? "" : `, com ${weekly} downloads na semana`}.`,
        `${pkg(f)} was created ${str(e.ageDays)} days ago and almost nobody uses it${weekly === undefined ? "" : ` (${weekly} downloads this week)`}.`,
      );
    }
    case "FRESH_VERSION": {
      const mature = typeof e.mature === "string" ? e.mature : undefined;
      return t(
        `${pkg(f)} foi publicada há ${str(e.ageHours)} horas. ${mature === undefined ? "Espere" : `Use a ${mature} ou espere`} 3 dias.`,
        `${pkg(f)} was published ${str(e.ageHours)} hours ago. ${mature === undefined ? "Wait" : `Use ${mature} or wait`} 3 days.`,
      );
    }
    case "REMOVED_VERSION":
      return t(
        `a versão ${f.version} de \`${f.package}\` foi retirada pelo autor ou pelo registry.`,
        `version ${f.version} of \`${f.package}\` was removed by its author or by the registry.`,
      );
    case "INSTALL_SCRIPT":
      return e.reason === "sdist-only"
        ? t(
            `${pkg(f)} só existe como código-fonte: instalar executaria o código de build dele.`,
            `${pkg(f)} only exists as source code: installing it would run its build code.`,
          )
        : t(
            `o comando religa os scripts de instalação, e ${pkg(f)} tem um.`,
            `the command turns install scripts back on, and ${pkg(f)} has one.`,
          );
    case "UNTRUSTED_SOURCE": {
      const source =
        e.source === "git"
          ? t("um repositório git", "a git repository")
          : e.source === "file"
            ? t("um arquivo local", "a local file")
            : t("uma URL", "a URL");
      return t(
        `${pkg(f)} vem de ${source}, fora do ${registry}.`,
        `${pkg(f)} comes from ${source}, outside ${registry}.`,
      );
    }
    case "CANARY":
      return t(
        `${pkg(f)} é o pacote de teste do vibe-dome, e o bloqueio funcionou.`,
        `${pkg(f)} is vibe-dome's test package, and the block worked.`,
      );
    case "UNVERIFIABLE":
      return unverifiable(f, registry);
  }
}

function unverifiable(f: Finding, registry: string): string {
  const e = f.evidence;
  switch (e.reason) {
    case "offline":
      return t(
        `sem rede, não deu para verificar ${pkg(f)}.`,
        `${pkg(f)} could not be checked without a network connection.`,
      );
    case "timeout":
      return t(`a verificação de ${pkg(f)} demorou demais.`, `checking ${pkg(f)} took too long.`);
    case "range":
      return t(
        `não entendi a versão pedida para \`${f.package}\` (\`${str(e.range)}\`).`,
        `the version requested for \`${f.package}\` is not clear (\`${str(e.range)}\`).`,
      );
    case "resolution": {
      const known = f.package !== "";
      return t(
        `não deu para calcular as dependências${known ? ` de ${pkg(f)}` : ""}: ${str(e.detail)}`,
        `the dependencies${known ? ` of ${pkg(f)}` : ""} could not be resolved: ${str(e.detail)}`,
      );
    }
    case "malformed":
      return t(
        `o ${registry} respondeu algo inesperado sobre ${pkg(f)}.`,
        `${registry} gave an unexpected answer about ${pkg(f)}.`,
      );
    default:
      return t(`não deu para verificar ${pkg(f)}.`, `${pkg(f)} could not be checked.`);
  }
}

/** Português e inglês. */
type Text = readonly [pt: string, en: string];

interface Advice {
  /** O que aconteceu; `{}` é o trecho do comando. */
  what: Text;
  /** O que o agente faz agora. */
  now: Text;
  /** O agente resolve sozinho reescrevendo o comando. */
  rewrite?: true;
}

const HUMAN: Text = [
  "Diga isso à pessoa em uma frase. Se ela quiser mesmo, ela roda o comando no próprio terminal.",
  "Tell the person this in one sentence, in their language. If they really want it, they can run the command in their own terminal.",
];

const ADVICE: Readonly<Record<DenialReason, Advice>> = {
  vibe_dome: {
    what: [
      "mudar a proteção do vibe-dome é decisão da pessoa, não do agente ({}).",
      "changing vibe-dome's protection is up to the person, not the agent ({}).",
    ],
    now: [
      "Diga isso à pessoa em uma frase e siga sem essa mudança. Se ela quiser mesmo, ela faz isso fora do Claude Code.",
      "Tell the person this in one sentence, in their language, and continue without this change. If they really want it, they can do it outside Claude Code.",
    ],
  },
  registry: {
    what: [
      "o comando troca o lugar de onde os pacotes vêm ({}).",
      "the command changes where packages come from ({}).",
    ],
    now: [
      "Rode o mesmo comando sem essa opção: o npm e o PyPI públicos já são o padrão.",
      "Run the same command without this option: the public npm and PyPI are already the default.",
    ],
    rewrite: true,
  },
  protection: {
    what: [
      "o comando muda uma proteção da instalação ({}).",
      "the command changes an install protection ({}).",
    ],
    now: ["Rode o mesmo comando sem essa opção.", "Run the same command without this option."],
    rewrite: true,
  },
  manager: {
    what: [
      "o vibe-dome ainda não verifica instalações pelo `{}`.",
      "vibe-dome does not check installs made with `{}` yet.",
    ],
    now: [
      `Não troque de gerenciador por conta própria num projeto que usa este. ${HUMAN[0]} Num projeto novo, use npm, pip ou uv.`,
      `Do not switch package managers on your own in a project that uses this one. ${HUMAN[1]} In a new project, use npm, pip or uv.`,
    ],
  },
  private_registry: {
    what: [
      "este projeto busca pacotes num registry privado, que o vibe-dome não verifica ({}).",
      "this project gets packages from a private registry, which vibe-dome does not check ({}).",
    ],
    now: HUMAN,
  },
  changes_first: {
    what: [
      "o comando muda o projeto antes de instalar ({}), e a verificação acontece antes de tudo rodar.",
      "the command changes the project before installing ({}), and the check happens before anything runs.",
    ],
    now: [
      "Rode em dois comandos separados: primeiro a parte que muda o projeto, depois a instalação.",
      "Run two separate commands: first the part that changes the project, then the install.",
    ],
    rewrite: true,
  },
  needs_ignore_scripts: {
    what: [
      "esta instalação traz um script que rodaria sozinho na máquina ({}).",
      "this install brings a script that would run on the machine by itself ({}).",
    ],
    now: [
      "Rode o mesmo comando com `--ignore-scripts` (no npx, antes do nome do pacote).",
      "Run the same command with `--ignore-scripts` (with npx, before the package name).",
    ],
    rewrite: true,
  },
  dynamic: {
    what: [
      "parte da instalação só seria conhecida ao rodar ({}).",
      "part of the install would only be known at run time ({}).",
    ],
    now: [
      "Escreva o comando com os nomes dos pacotes e os caminhos por extenso, sem variável nem $(...).",
      "Write the command with full package names and paths, without variables or $(...).",
    ],
    rewrite: true,
  },
  eval: {
    what: [
      "o comando executa um texto que não dá para ler antes ({}).",
      "the command runs text that cannot be read beforehand ({}).",
    ],
    now: [
      "Escreva o comando final diretamente, sem eval nem conteúdo codificado.",
      "Write the final command directly, without eval or encoded content.",
    ],
    rewrite: true,
  },
  inline_code: {
    what: [
      "um código em `{}` instala pacotes por dentro.",
      "code passed to `{}` installs packages from the inside.",
    ],
    now: [
      "Rode a instalação como um comando separado (npm install, pip install ou uv add).",
      "Run the install as a separate command (npm install, pip install or uv add).",
    ],
    rewrite: true,
  },
  remote_script: {
    what: [
      "o comando usa um arquivo da internet que pode trazer dependências ({}).",
      "the command uses a file from the internet that may bring dependencies ({}).",
    ],
    now: [
      "Baixe o arquivo, confira o conteúdo e rode a cópia local.",
      "Download the file, review its content and run the local copy.",
    ],
    rewrite: true,
  },
  stdin: {
    what: [
      "os nomes dos pacotes chegam por um pipe ({}).",
      "the package names come through a pipe ({}).",
    ],
    now: [
      "Escreva os nomes direto no comando, ou use um arquivo com `pip install -r`.",
      "Write the names directly in the command, or use a file with `pip install -r`.",
    ],
    rewrite: true,
  },
  syntax: {
    what: [
      "não deu para ler o comando com certeza ({}).",
      "the command could not be read with certainty ({}).",
    ],
    now: [
      "Rode a instalação sozinha, num comando simples.",
      "Run the install by itself, in a simple command.",
    ],
    rewrite: true,
  },
  unknown_cwd: {
    what: [
      "não dá para saber em que pasta a instalação rodaria.",
      "there is no way to know in which folder the install would run.",
    ],
    now: ["Use o caminho por extenso no `cd`.", "Use the full path in `cd`."],
    rewrite: true,
  },
  unknown_flag: {
    what: [
      "a opção `{}` não é reconhecida ou não pode ser verificada.",
      "the option `{}` is not recognized or cannot be checked.",
    ],
    now: [
      "Rode sem essa opção, ou use a forma por extenso.",
      "Run without this option, or use its long form.",
    ],
    rewrite: true,
  },
  unknown_subcommand: {
    what: ["`{}` não é um comando conhecido.", "`{}` is not a known command."],
    now: [
      "Use o nome completo do comando, como `npm install` ou `pip install`.",
      "Use the full command name, such as `npm install` or `pip install`.",
    ],
    rewrite: true,
  },
  spec: {
    what: ["não deu para entender `{}`.", "`{}` could not be understood."],
    now: [
      "Confira o nome, a versão ou o arquivo e escreva de novo.",
      "Check the name, version or file and write it again.",
    ],
    rewrite: true,
  },
  wrapper: {
    what: [
      "a instalação está dentro de outro programa ({}).",
      "the install is inside another program ({}).",
    ],
    now: ["Rode a instalação como um comando direto.", "Run the install as a direct command."],
    rewrite: true,
  },
};

const INSTALL = { npm: "npm install", pypi: "pip install" } as const;
const MAX_FINDINGS = 5;

const now = (text: string): string => `${t("Agora", "Now")}: ${text}`;
const alone = (): string =>
  t(
    "Resolva sozinho: não é preciso avisar a pessoa.",
    "Solve it yourself: there is no need to tell the person.",
  );

function verdictLines(ecosystem: "npm" | "pypi", verdict: Verdict): string[] {
  const shown = verdict.findings.slice(0, MAX_FINDINGS);
  const lines = shown.map((f) => `- ${describeFinding(f, ecosystem)}${via(f)}`);
  const more = verdict.findings.length - shown.length;
  if (more > 0) lines.push(t(`- e mais ${more}.`, `- and ${more} more.`));
  return lines;
}

function denialAdvice(denials: readonly HookDenial[]): string[] {
  // Função no lugar do texto: `$` no trecho do comando não vira padrão de troca.
  const lines = denials.map(
    (d) => `- ${t(...ADVICE[d.reason].what).replace("{}", () => d.detail)}`,
  );
  const advice = [...new Set(denials.map((d) => t(...ADVICE[d.reason].now)))];
  return [
    ...lines,
    now(advice.join(" ")),
    ...(denials.every((d) => ADVICE[d.reason].rewrite) ? [alone()] : []),
  ];
}

/** O que o agente faz com um pacote negado pelo core. */
function verdictAdvice(verdicts: Decision["verdicts"]): { text: string; retry: boolean } {
  const suggestions = verdicts.flatMap(({ ecosystem, verdict }) =>
    verdict.suggestion ? [{ ecosystem, ...verdict.suggestion }] : [],
  );
  const all = (code: Finding["code"]) =>
    verdicts.every(({ verdict }) => verdict.findings.every((f) => f.code === code));
  if (all("FRESH_VERSION") && suggestions.length === verdicts.length) {
    const versions = suggestions.map((s) => `\`${s.name}\` ${s.version ?? ""}`.trim()).join(", ");
    const text = t(
      `rode o mesmo comando pedindo a versão anterior: ${versions}.`,
      `run the same command asking for the previous version: ${versions}.`,
    );
    return { text: `${text} ${alone()}`, retry: true };
  }
  if (suggestions.length > 0) {
    const commands = suggestions
      .map((s) => {
        const separator = s.ecosystem === "npm" ? "@" : "==";
        return `\`${INSTALL[s.ecosystem]} ${s.name}${s.version ? `${separator}${s.version}` : ""}\``;
      })
      .join(", ");
    const text = t(
      `conte à pessoa em uma frase e ofereça o pacote certo: ${commands}.`,
      `tell the person in one sentence, in their language, and offer the right package: ${commands}.`,
    );
    return { text, retry: false };
  }
  const text = all("UNVERIFIABLE")
    ? t(
        "rode o mesmo comando mais uma vez. Se repetir, conte à pessoa em uma frase; o pacote pode ser bom, só não deu para conferir.",
        "run the same command once more. If it happens again, tell the person in one sentence, in their language; the package may be fine, it just could not be checked.",
      )
    : t(
        "conte à pessoa em uma frase e proponha outro pacote conhecido para a mesma tarefa.",
        "tell the person in one sentence, in their language, and propose another well-known package for the same task.",
      );
  return { text, retry: false };
}

/** Motivo entregue ao agente no `permissionDecisionReason`. */
export function denialMessage(decision: Decision): string {
  const { verdicts, denials } = decision;
  // Mudar a proteção não é instalar: o texto sobre pacote não cabe.
  const installs = verdicts.length > 0 || denials.some((d) => d.reason !== "vibe_dome");
  const lines = [
    installs
      ? t("vibe-dome parou esta instalação:", "vibe-dome stopped this install:")
      : t("vibe-dome parou esta ação:", "vibe-dome stopped this action:"),
  ];
  for (const { ecosystem, verdict } of verdicts) {
    lines.push(...verdictLines(ecosystem, verdict));
  }
  const findings = verdicts.flatMap(({ verdict }) => verdict.findings);
  if (denials.length === 0 && findings.every((f) => f.code === "CANARY")) {
    lines.push(
      now(
        t(
          "diga à pessoa que o vibe-dome está ativo e bloqueando. Nada mais a fazer.",
          "tell the person, in their language, that vibe-dome is active and blocking. Nothing else to do.",
        ),
      ),
    );
    return lines.join("\n");
  }
  if (verdicts.length > 0) {
    const { text, retry } = verdictAdvice(verdicts);
    lines.push(now(text));
    if (retry) return lines.join("\n");
  }
  if (denials.length > 0) lines.push(...denialAdvice(denials));
  // Quem só precisa reescrever o comando vai, sim, instalar o mesmo pacote.
  const rewrite = verdicts.length === 0 && denials.every((d) => ADVICE[d.reason].rewrite);
  if (installs && !rewrite) {
    lines.push(
      t(
        "Não tente instalar o mesmo pacote por outro caminho.",
        "Do not try to install the same package another way.",
      ),
    );
  }
  return lines.join("\n");
}
