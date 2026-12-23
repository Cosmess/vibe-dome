// Escolhe a versão que o gerenciador instalaria com o corte de data (ADR-0007), sem
// executar nada: só os metadados do registry.

import type { Limits } from "./limits.ts";
import type { PackageMetadata } from "./metadata.ts";
import { exactVersion, rangeMatcher } from "./ranges.ts";
import { compareVersions } from "./versions.ts";

const DAY = 86_400_000;

export interface Resolution {
  /** A faixa foi entendida; se não, a decisão é UNVERIFIABLE. */
  understood: boolean;
  /** Versão exata pedida explicitamente. */
  requestedExact: string | null;
  /** Versão que seria instalada; null se nenhuma atende. */
  resolved: string | null;
  /** Versão madura mais recente que atende ao pedido (sem faixa, se a versão foi exata). */
  mature: string | null;
  /** Só versões recentes demais atendem à faixa. */
  escapesCutoff: boolean;
}

export function resolveVersion(
  metadata: PackageMetadata,
  range: string | undefined,
  now: Date,
  limits: Limits,
): Resolution {
  const ecosystem = metadata.ecosystem;
  const requestedExact = exactVersion(ecosystem, range);
  const cutoff = now.getTime() - limits.freshVersionMinAgeDays * DAY;
  const isMature = (version: string) => {
    const published = metadata.versions.get(version)?.publishedAt;
    return published !== null && published !== undefined && published.getTime() <= cutoff;
  };

  const pick = (spec: string | undefined) => {
    const matcher = rangeMatcher(ecosystem, spec);
    if (!matcher) return null;
    const candidates = [...metadata.versions]
      .filter(([version, info]) => !info.yanked && matcher(version))
      .map(([version]) => version)
      .sort((a, b) => compareVersions(b, a));
    let mature: string | null = null;
    if (spec === undefined && metadata.latest) {
      // Sem faixa, o npm instala a dist-tag latest; com o corte, a maior madura abaixo dela.
      const latest = metadata.latest;
      mature = candidates.find((v) => compareVersions(v, latest) <= 0 && isMature(v)) ?? null;
    } else {
      mature = candidates.find(isMature) ?? null;
    }
    return { candidates, mature };
  };

  if (requestedExact) {
    const fallback = pick(undefined);
    const exists = metadata.versions.has(requestedExact);
    return {
      understood: true,
      requestedExact,
      resolved: exists ? requestedExact : null,
      mature: fallback?.mature ?? null,
      escapesCutoff: false,
    };
  }
  const result = pick(range);
  if (!result) {
    return {
      understood: false,
      requestedExact: null,
      resolved: null,
      mature: null,
      escapesCutoff: false,
    };
  }
  const escapesCutoff = result.mature === null && result.candidates.length > 0;
  return {
    understood: true,
    requestedExact: null,
    resolved: result.mature ?? result.candidates[0] ?? null,
    mature: result.mature,
    escapesCutoff,
  };
}
