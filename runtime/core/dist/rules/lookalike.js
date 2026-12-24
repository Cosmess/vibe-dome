// LOOKALIKE: o nome parece o de um pacote popular, e o pacote tem muito menos uso.
//
// Compara com a lista local de populares: variação de separador ou de caractere
// parecido, distância de edição com transposição, prefixo ou sufixo de imitação e
// escopo falso. Pacote popular nunca é LOOKALIKE (SPEC, "Detalhes que evitam erro").
//
// Escopos do npm têm dono: só a organização publica em `@aws-sdk/` ou `@types/`. Por
// isso um pacote dentro de um escopo popular nunca é imitação; um erro de digitação ali
// (`@types/nod`) simplesmente não existe e cai em NOT_FOUND.
import { maxDistanceFor } from "../limits.js";
import { canonicalName, editDistance, impostorAffix, skeleton, splitScope } from "../names.js";
function compareBare(bare, target, limits) {
    if (bare === target.bare)
        return null;
    if (skeleton(bare) === target.skeleton)
        return { target, method: "skeleton", distance: 0 };
    if (impostorAffix(bare, target.bare))
        return { target, method: "affix", distance: 0 };
    const max = maxDistanceFor(target.bare.length, limits);
    if (max === 0)
        return null;
    const distance = editDistance(bare, target.bare, max);
    return distance <= max ? { target, method: "distance", distance } : null;
}
function findMatches(ecosystem, name, base, limits) {
    const popular = base.popular(ecosystem);
    const { scope, name: bare } = ecosystem === "npm" ? splitScope(name) : { scope: null, name };
    const matches = [];
    if (scope === null) {
        for (const target of popular.entries) {
            if (target.scope !== null)
                continue;
            const match = compareBare(bare, target, limits);
            if (match)
                matches.push(match);
        }
        return matches;
    }
    // Dentro de um escopo popular, quem publica é o dono do escopo.
    if (popular.scopes.has(scope))
        return matches;
    // Escopo desconhecido: erro de digitação num escopo popular com o mesmo nome
    // (`@typess/node`) ou o projeto popular imitado como organização (`@axios/axios`).
    for (const target of popular.entries) {
        if (target.scope === null) {
            const impersonates = target.bare === bare && skeleton(scope) === target.skeleton;
            if (impersonates)
                matches.push({ target, method: "scope", distance: 0 });
            continue;
        }
        if (target.bare !== bare)
            continue;
        const max = Math.max(1, maxDistanceFor(target.scope.length, limits));
        if (skeleton(scope) === skeleton(target.scope) ||
            editDistance(scope, target.scope, max) <= max) {
            matches.push({ target, method: "scope", distance: 0 });
        }
    }
    return matches;
}
export function lookalike(input) {
    const { ecosystem, base, limits } = input;
    const name = canonicalName(ecosystem, input.name);
    const popular = base.popular(ecosystem);
    if (popular.get(name))
        return [];
    if (input.established === true)
        return [];
    const matches = findMatches(ecosystem, name, base, limits);
    if (matches.length === 0)
        return [];
    matches.sort((a, b) => a.distance - b.distance || (b.target.downloads ?? 0) - (a.target.downloads ?? 0));
    const best = matches[0];
    const downloads = best.target.downloads;
    const targetWeekly = downloads === null ? null : popular.period === "week" ? downloads : Math.round(downloads / 4.3);
    if (input.weeklyDownloads !== null) {
        // Sem downloads do alvo (npm com escopo), vale só o teto absoluto.
        const tooPopular = input.weeklyDownloads >= limits.lookalikeMaxWeeklyDownloads ||
            (targetWeekly !== null &&
                input.weeklyDownloads * limits.lookalikeDownloadRatio >= targetWeekly);
        if (tooPopular)
            return [];
    }
    const evidence = {
        target: best.target.name,
        method: best.method,
        distance: best.distance,
    };
    if (targetWeekly !== null)
        evidence.targetWeeklyDownloads = targetWeekly;
    if (input.weeklyDownloads !== null)
        evidence.weeklyDownloads = input.weeklyDownloads;
    return [{ code: "LOOKALIKE", package: input.name, path: [input.name], evidence }];
}
//# sourceMappingURL=lookalike.js.map