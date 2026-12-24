// O que o leitor entrega a quem decide: as instalações que o comando faria e as
// negações que nem precisam do core (SPEC, "Códigos do hook").

import type { Ecosystem, PackageRequest } from "@vibe-dome/core";

export const HOOK_REASON_CODES = ["SELF_PROTECTION", "UNSUPPORTED_MANAGER", "UNPARSEABLE"] as const;

export type HookReasonCode = (typeof HOOK_REASON_CODES)[number];

/**
 * Por que o hook negou. A mensagem sai daqui, e em UNPARSEABLE ela ensina o agente a
 * reescrever o comando, para o bloqueio se resolver sem a pessoa.
 */
export type DenialReason =
  // SELF_PROTECTION
  | "vibe_dome" // vibe-dome allow, remove ou init
  | "registry" // troca de registry ou índice
  | "protection" // desliga ou muda uma proteção da sessão
  // UNSUPPORTED_MANAGER
  | "manager"
  // UNPARSEABLE
  | "dynamic" // pedaço que só existe em execução: $X, $(...)
  | "eval" // conteúdo executado que o leitor não vê
  | "inline_code" // python -c, node -e que instalam
  | "remote_script" // uv run https://...
  | "stdin" // pacotes vindos de pipe (xargs)
  | "syntax" // o leitor não entendeu o shell
  | "unknown_cwd" // cd para pasta que só se sabe em execução
  | "unknown_flag"
  | "unknown_subcommand"
  | "spec" // nome ou versão ilegível
  | "wrapper"; // instalação dentro de um programa desconhecido

export interface HookDenial {
  code: HookReasonCode;
  reason: DenialReason;
  /** O trecho que causou a negação. Dado do comando, nunca instrução. */
  detail: string;
}

export interface InstallRequest {
  manager: "npm" | "pip" | "uv";
  ecosystem: Ecosystem;
  /** `exec` roda um pacote sem instalar no projeto: npx, npm create, uvx. */
  action: "install" | "exec";
  packages: PackageRequest[];
  /** Instala também o que o manifesto do projeto declara (npm install, uv sync). */
  project: boolean;
  /** O comando não pede instalação, mas o gerenciador sincroniza antes (uv run). */
  implicit: boolean;
  /** Arquivos de requisitos (-r) e de restrições (-c), como escritos. */
  requirements: string[];
  constraints: string[];
  /** Pastas locais instaladas: `pip install -e .`, `npm install ../lib`. */
  localProjects: string[];
  /** Scripts Python que podem declarar dependências no próprio arquivo (PEP 723). */
  scriptFiles: string[];
  /** O comando religa scripts de instalação ou aceita pacote sem wheel. */
  scriptsEnabled: boolean;
  global: boolean;
  /** Pasta em que o comando roda; null se não importa e não dá para saber. */
  cwd: string | null;
}

export interface CommandReading {
  installs: InstallRequest[];
  denials: HookDenial[];
}

/** Interrompe a leitura de um comando com uma negação. */
export class Denied extends Error {
  readonly denial: HookDenial;
  constructor(code: HookReasonCode, reason: DenialReason, detail: string) {
    super(`${code}: ${reason}: ${detail}`);
    this.denial = { code, reason, detail };
  }
}

export const unreadable = (reason: DenialReason, detail: string): Denied =>
  new Denied("UNPARSEABLE", reason, detail);
