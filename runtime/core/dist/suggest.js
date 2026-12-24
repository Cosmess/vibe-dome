// Sugestão do veredito: o pacote certo, quando uma regra sabe qual é.
// Prioridade: IMPORT_NAME, LOOKALIKE, FRESH_VERSION, e para NOT_FOUND o popular mais próximo.
import { maxDistanceFor } from "./limits.js";
import { canonicalName, editDistance, splitScope } from "./names.js";
/** Popular mais próximo do nome, no mesmo escopo; ignora a posse de escopo. */
export function closestPopular(ecosystem, name, base, limits) {
    const canonical = canonicalName(ecosystem, name);
    const { scope, name: bare } = ecosystem === "npm" ? splitScope(canonical) : { scope: null, name: canonical };
    let best = null;
    for (const entry of base.popular(ecosystem).entries) {
        if (entry.scope !== scope || entry.canonical === canonical)
            continue;
        const max = Math.max(1, maxDistanceFor(entry.bare.length, limits));
        const distance = editDistance(bare, entry.bare, max);
        if (distance > max)
            continue;
        const downloads = entry.downloads ?? 0;
        if (!best ||
            distance < best.distance ||
            (distance === best.distance && downloads > best.downloads)) {
            best = { name: entry.name, distance, downloads };
        }
    }
    return best?.name ?? null;
}
export function suggestionFor(findings, ecosystem, base, limits) {
    const byCode = (code) => findings.find((f) => f.code === code);
    const target = (f) => typeof f?.evidence.target === "string" ? f.evidence.target : null;
    const named = target(byCode("IMPORT_NAME")) ?? target(byCode("LOOKALIKE"));
    if (named)
        return { name: named };
    const fresh = byCode("FRESH_VERSION");
    if (fresh && typeof fresh.evidence.mature === "string") {
        return { name: fresh.package, version: fresh.evidence.mature };
    }
    const missing = byCode("NOT_FOUND");
    if (missing && missing.evidence.reason !== "version") {
        const closest = closestPopular(ecosystem, missing.package, base, limits);
        if (closest)
            return { name: closest };
    }
    return undefined;
}
//# sourceMappingURL=suggest.js.map