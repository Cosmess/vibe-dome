// FRESH_VERSION: versão publicada há menos de 3 dias, pedida explicitamente ou resolvida
// apesar do corte de data. Não se aplica quando a versão corrige falha listada no OSV.
import { ageInDays, finding } from "./context.js";
export const freshVersion = (context) => {
    const { metadata, limits } = context;
    if (!metadata?.exists || context.fixesKnownVulnerability)
        return [];
    const target = context.requestedExact ?? (context.escapesCutoff ? context.resolved : null);
    if (!target)
        return [];
    const info = metadata.versions.get(target);
    const age = ageInDays(info?.publishedAt ?? null, context.now);
    if (age === null || age >= limits.freshVersionMinAgeDays)
        return [];
    const evidence = { ageHours: Math.floor(age * 24) };
    if (context.mature)
        evidence.mature = context.mature;
    return [finding(context, "FRESH_VERSION", evidence, target)];
};
//# sourceMappingURL=fresh-version.js.map