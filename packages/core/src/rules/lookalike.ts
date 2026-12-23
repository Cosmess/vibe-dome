// LOOKALIKE: o nome parece o de um pacote popular, e o pacote tem muito menos uso.
//
// Compara com a lista local de populares: variação de separador ou de caractere
// parecido, distância de edição com transposição, prefixo ou sufixo de imitação e
// escopo falso. Pacote popular nunca é LOOKALIKE (SPEC, "Detalhes que evitam erro").
//
// Escopos do npm têm dono: só a organização publica em `@aws-sdk/` ou `@types/`. Por
// isso um pacote dentro de um escopo popular nunca é imitação; um erro de digitação ali
// (`@types/nod`) simplesmente não existe e cai em NOT_FOUND.

import type { LocalBase, PopularEntry } from "../base/local-base.ts";
import { type Limits, maxDistanceFor } from "../limits.ts";
import { canonicalName, editDistance, impostorAffix, skeleton, splitScope } from "../names.ts";
import type { Ecosystem, Finding } from "../types.ts";

export interface LookalikeInput {
  ecosystem: Ecosystem;
  name: string;
  /** Downloads da última semana do candidato; null quando não se sabe (PyPI, offline). */
  weeklyDownloads: number | null;
  /**
   * Pacote estabelecido (idade e número de versões acima dos limites), calculado a partir
   * do registry. Substitui os downloads no PyPI. Ausente quando não se sabe (offline).
   */
  established?: boolean;
  base: LocalBase;
  limits: Limits;
}

type Method = "skeleton" | "distance" | "affix" | "scope";

interface Match {
  target: PopularEntry;
  method: Method;
  distance: number;
}

function compareBare(bare: string, target: PopularEntry, limits: Limits): Match | null {
  if (bare === target.bare) return null;
  if (skeleton(bare) === target.skeleton) return { target, method: "skeleton", distance: 0 };
  if (impostorAffix(bare, target.bare)) return { target, method: "affix", distance: 0 };
  const max = maxDistanceFor(target.bare.length, limits);
  if (max === 0) return null;
  const distance = editDistance(bare, target.bare, max);
  return distance <= max ? { target, method: "distance", distance } : null;
}

function findMatches(ecosystem: Ecosystem, name: string, base: LocalBase, limits: Limits): Match[] {
  const popular = base.popular(ecosystem);
  const { scope, name: bare } = ecosystem === "npm" ? splitScope(name) : { scope: null, name };
  const matches: Match[] = [];

  if (scope === null) {
    for (const target of popular.entries) {
      if (target.scope !== null) continue;
      const match = compareBare(bare, target, limits);
      if (match) matches.push(match);
    }
    return matches;
  }

  // Dentro de um escopo popular, quem publica é o dono do escopo.
  if (popular.scopes.has(scope)) return matches;

  // Escopo desconhecido: erro de digitação num escopo popular com o mesmo nome
  // (`@typess/node`) ou o projeto popular imitado como organização (`@axios/axios`).
  for (const target of popular.entries) {
    if (target.scope === null) {
      const impersonates = target.bare === bare && skeleton(scope) === target.skeleton;
      if (impersonates) matches.push({ target, method: "scope", distance: 0 });
      continue;
    }
    if (target.bare !== bare) continue;
    const max = Math.max(1, maxDistanceFor(target.scope.length, limits));
    if (
      skeleton(scope) === skeleton(target.scope) ||
      editDistance(scope, target.scope, max) <= max
    ) {
      matches.push({ target, method: "scope", distance: 0 });
    }
  }
  return matches;
}

export function lookalike(input: LookalikeInput): Finding[] {
  const { ecosystem, base, limits } = input;
  const name = canonicalName(ecosystem, input.name);
  const popular = base.popular(ecosystem);
  if (popular.get(name)) return [];
  if (input.established === true) return [];

  const matches = findMatches(ecosystem, name, base, limits);
  if (matches.length === 0) return [];
  matches.sort(
    (a, b) => a.distance - b.distance || (b.target.downloads ?? 0) - (a.target.downloads ?? 0),
  );
  const best = matches[0] as Match;

  const downloads = best.target.downloads;
  const targetWeekly =
    downloads === null ? null : popular.period === "week" ? downloads : Math.round(downloads / 4.3);
  if (input.weeklyDownloads !== null) {
    // Sem downloads do alvo (npm com escopo), vale só o teto absoluto.
    const tooPopular =
      input.weeklyDownloads >= limits.lookalikeMaxWeeklyDownloads ||
      (targetWeekly !== null &&
        input.weeklyDownloads * limits.lookalikeDownloadRatio >= targetWeekly);
    if (tooPopular) return [];
  }

  const evidence: Finding["evidence"] = {
    target: best.target.name,
    method: best.method,
    distance: best.distance,
  };
  if (targetWeekly !== null) evidence.targetWeeklyDownloads = targetWeekly;
  if (input.weeklyDownloads !== null) evidence.weeklyDownloads = input.weeklyDownloads;
  return [{ code: "LOOKALIKE", package: input.name, path: [input.name], evidence }];
}
