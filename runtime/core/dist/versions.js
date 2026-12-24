// Comparação de versões sem dependências.
//
// Cobre o SemVer do npm e uma aproximação da PEP 440 suficiente para as faixas de
// malware do OSV: partes numéricas comparadas como número e pré-lançamento (`-rc.1`,
// `a1`, `b2`, `rc1`, `.dev0`) antes do lançamento final.
const PRE_RELEASE = /^(.*?\d)(?:[-.]?)((?:a|b|c|rc|alpha|beta|pre|preview|dev)\.?\d*.*)$/i;
function parse(version) {
    const clean = version.trim().replace(/^v/i, "").split("+")[0] ?? "";
    let main = clean;
    let pre = null;
    const dash = clean.indexOf("-");
    if (dash >= 0) {
        main = clean.slice(0, dash);
        pre = clean.slice(dash + 1);
    }
    else {
        const match = PRE_RELEASE.exec(clean);
        if (match?.[1] && match[2]) {
            main = match[1];
            pre = match[2];
        }
    }
    const release = main.split(/[.]/).map((part) => {
        const n = Number.parseInt(part, 10);
        return Number.isNaN(n) ? 0 : n;
    });
    return { release, pre };
}
function comparePre(a, b) {
    const pa = a.split(/[.-]/);
    const pb = b.split(/[.-]/);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const x = pa[i];
        const y = pb[i];
        if (x === undefined)
            return -1;
        if (y === undefined)
            return 1;
        const nx = /^\d+$/.test(x) ? Number(x) : null;
        const ny = /^\d+$/.test(y) ? Number(y) : null;
        if (nx !== null && ny !== null) {
            if (nx !== ny)
                return nx < ny ? -1 : 1;
        }
        else if (nx !== null) {
            return -1;
        }
        else if (ny !== null) {
            return 1;
        }
        else if (x !== y) {
            return x < y ? -1 : 1;
        }
    }
    return 0;
}
/** Negativo se a < b, zero se iguais, positivo se a > b. */
export function compareVersions(a, b) {
    const pa = parse(a);
    const pb = parse(b);
    for (let i = 0; i < Math.max(pa.release.length, pb.release.length); i++) {
        const x = pa.release[i] ?? 0;
        const y = pb.release[i] ?? 0;
        if (x !== y)
            return x < y ? -1 : 1;
    }
    if (pa.pre === pb.pre)
        return 0;
    if (pa.pre === null)
        return 1;
    if (pb.pre === null)
        return -1;
    return comparePre(pa.pre, pb.pre);
}
/**
 * Se `version` está coberta por um token da base de maliciosos: versão exata
 * (`1.14.1`) ou faixa (`[1.0.0,1.2.11)`, `[1.0.0,1.2.11]`, `[2.0.0,)`).
 */
export function versionMatchesToken(version, token) {
    const range = /^\[([^,]*),([^)\]]*)([)\]])$/.exec(token);
    if (!range)
        return compareVersions(version, token) === 0 && version.trim() === token.trim();
    const [, start = "", end = "", close] = range;
    if (start !== "" && start !== "0" && compareVersions(version, start) < 0)
        return false;
    if (end === "")
        return true;
    const cmp = compareVersions(version, end);
    return close === "]" ? cmp <= 0 : cmp < 0;
}
//# sourceMappingURL=versions.js.map