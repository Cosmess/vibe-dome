// Limites numéricos das regras, num único lugar (SPEC, "Regras de decisão").
// São valores iniciais: o benchmark calibra cada um antes da versão 0.1.

export interface Limits {
  /** NEW_PACKAGE: pacote criado há menos destes dias... */
  newPackageMaxAgeDays: number;
  /** ...e com menos downloads por semana que isto. */
  newPackageMaxWeeklyDownloads: number;
  /** FRESH_VERSION e corte de data: idade mínima de uma versão. */
  freshVersionMinAgeDays: number;
  /** LOOKALIKE: o candidato precisa ter menos que downloads do alvo / esta razão... */
  lookalikeDownloadRatio: number;
  /** ...e menos que estes downloads por semana, em números absolutos. */
  lookalikeMaxWeeklyDownloads: number;
  /** LOOKALIKE: pacote com esta idade em dias... */
  establishedMinAgeDays: number;
  /** ...e pelo menos este número de versões é estabelecido e não é imitação. */
  establishedMinVersions: number;
  /** LOOKALIKE: distância máxima de edição pelo tamanho do nome do alvo. */
  lookalikeMaxDistance: { upTo: number; distance: number }[];
  /** Prazo da avaliação de um pacote, com uma nova tentativa de rede (ADR-0019), em milissegundos (falha fechada ao estourar). */
  decisionTimeoutMs: number;
  /** Prazo de cada requisição HTTP, em milissegundos. */
  requestTimeoutMs: number;
  /** Prazo da resolução da árvore pelo gerenciador (npm, pip, uv), em milissegundos. */
  treeTimeoutMs: number;
}

export const DEFAULT_LIMITS: Limits = {
  newPackageMaxAgeDays: 30,
  newPackageMaxWeeklyDownloads: 1_000,
  freshVersionMinAgeDays: 3,
  lookalikeDownloadRatio: 100,
  lookalikeMaxWeeklyDownloads: 10_000,
  establishedMinAgeDays: 365,
  establishedMinVersions: 5,
  // Nomes curtos têm muitos vizinhos legítimos: até 3 caracteres, só variações
  // de separador, caractere parecido ou transposição contam.
  lookalikeMaxDistance: [
    { upTo: 3, distance: 0 },
    { upTo: 9, distance: 1 },
    { upTo: Number.POSITIVE_INFINITY, distance: 2 },
  ],
  decisionTimeoutMs: 15_000,
  requestTimeoutMs: 6_000,
  treeTimeoutMs: 60_000,
};

export function maxDistanceFor(targetLength: number, limits: Limits): number {
  for (const step of limits.lookalikeMaxDistance) {
    if (targetLength <= step.upTo) return step.distance;
  }
  return 0;
}
