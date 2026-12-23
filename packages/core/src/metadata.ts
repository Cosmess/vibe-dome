// Metadados de um pacote, iguais para npm e PyPI, montados pelos clientes a partir das
// respostas dos registries. As regras só leem esta forma.

import type { Ecosystem } from "./types.ts";

export interface VersionInfo {
  publishedAt: Date | null;
  deprecated: boolean;
  /** Retirada pelo autor (yanked no PyPI). */
  yanked: boolean;
  /** npm: tem preinstall, install ou postinstall. */
  hasInstallScript: boolean;
  /** PyPI: tem wheel; sem wheel, instalar exige executar código de build. */
  hasWheel: boolean;
}

export interface PackageMetadata {
  ecosystem: Ecosystem;
  name: string;
  /** O nome existe e tem pelo menos uma versão instalável. */
  exists: boolean;
  createdAt: Date | null;
  versions: ReadonlyMap<string, VersionInfo>;
  /** Versões que constam no histórico, mas foram removidas do registry. */
  removedVersions: ReadonlySet<string>;
  /** dist-tag latest do npm, ou a maior versão estável do PyPI. */
  latest: string | null;
  /** Pacote inteiro despublicado (npm). */
  unpublished: boolean;
  /** Resumo do PyPI, onde aparece o aviso de pacote descontinuado. */
  summary?: string;
}

export interface Vulnerability {
  id: string;
  aliases: string[];
  cwes: string[];
  withdrawn: boolean;
}

/** Malware no OSV: ID ou alias com MAL-, ou CWE-506 (SPEC, "Detalhes que evitam erro"). */
export function isMalware(vuln: Vulnerability): boolean {
  if (vuln.withdrawn) return false;
  return (
    vuln.id.startsWith("MAL-") ||
    vuln.aliases.some((alias) => alias.startsWith("MAL-")) ||
    vuln.cwes.includes("CWE-506")
  );
}
