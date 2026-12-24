// Escolhe a versão que o gerenciador instalaria com o corte de data (ADR-0007), sem
// executar nada: só os metadados do registry.
import { exactVersion, rangeMatcher } from "./ranges.js";
import { compareVersions } from "./versions.js";
const DAY = 86_400_000;
export function resolveVersion(metadata, range, now, limits) {
    const ecosystem = metadata.ecosystem;
    const requestedExact = exactVersion(ecosystem, range);
    const cutoff = now.getTime() - limits.freshVersionMinAgeDays * DAY;
    const isMature = (version) => {
        const published = metadata.versions.get(version)?.publishedAt;
        return published !== null && published !== undefined && published.getTime() <= cutoff;
    };
    const pick = (spec) => {
        const matcher = rangeMatcher(ecosystem, spec);
        if (!matcher)
            return null;
        const candidates = [...metadata.versions]
            .filter(([version, info]) => !info.yanked && matcher(version))
            .map(([version]) => version)
            .sort((a, b) => compareVersions(b, a));
        let mature = null;
        if (spec === undefined && metadata.latest) {
            // Sem faixa, o npm instala a dist-tag latest; com o corte, a maior madura abaixo dela.
            const latest = metadata.latest;
            mature = candidates.find((v) => compareVersions(v, latest) <= 0 && isMature(v)) ?? null;
        }
        else {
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
//# sourceMappingURL=resolve.js.map