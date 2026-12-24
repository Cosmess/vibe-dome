// Contexto que o motor monta para as regras. Cada regra é uma função pura dele.

import type { LocalBase } from "../base/local-base.ts";
import type { Limits } from "../limits.ts";
import type { PackageMetadata, Vulnerability } from "../metadata.ts";
import type { Finding, PackageRequest } from "../types.ts";

export interface RuleContext {
  request: PackageRequest;
  /** Caminho na árvore até este pacote; o primeiro é o pacote pedido. */
  path: string[];
  /** null: o registry respondeu que o nome não existe. */
  metadata: PackageMetadata | null;
  /** Versão que o gerenciador instalaria, com o corte de data. */
  resolved: string | null;
  /** Versão exata pedida explicitamente (`axios@1.14.1`, `requests==2.31.0`). */
  requestedExact: string | null;
  /** Versão madura mais recente que atende ao pedido (para sugestão). */
  mature: string | null;
  /** Só versões recentes demais atendem ao pedido: a resolução escapa do corte de data. */
  escapesCutoff: boolean;
  weeklyDownloads: number | null;
  /** Vulnerabilidades da versão resolvida, consultadas no OSV. */
  versionVulns: Vulnerability[];
  /** Vulnerabilidades do pacote inteiro; só consultadas para pacote não popular. */
  packageVulns: Vulnerability[];
  popular: boolean;
  /** Antigo e com várias versões, pelos dados do registry. */
  established: boolean;
  /** O comando religa scripts de instalação (o hook informa). */
  scriptsEnabled: boolean;
  /** A versão recente corrige uma falha listada no OSV para a anterior. */
  fixesKnownVulnerability: boolean;
  base: LocalBase;
  limits: Limits;
  now: Date;
}

export type Rule = (context: RuleContext) => Finding[];

export function finding(
  context: RuleContext,
  code: Finding["code"],
  evidence: Finding["evidence"],
  version?: string | null,
): Finding {
  const out: Finding = {
    code,
    package: context.request.name,
    path: context.path,
    evidence,
  };
  if (version) out.version = version;
  return out;
}

export const DAY = 86_400_000;

export function ageInDays(date: Date | null, now: Date): number | null {
  return date ? (now.getTime() - date.getTime()) / DAY : null;
}
