// Limites numéricos das regras, num único lugar (SPEC, "Regras de decisão").
// São valores iniciais: o benchmark calibra cada um antes da versão 0.1.
export const DEFAULT_LIMITS = {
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
export function maxDistanceFor(targetLength, limits) {
    for (const step of limits.lookalikeMaxDistance) {
        if (targetLength <= step.upTo)
            return step.distance;
    }
    return 0;
}
//# sourceMappingURL=limits.js.map