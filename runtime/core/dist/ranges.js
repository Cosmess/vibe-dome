// Faixas de versão sem dependências: ranges do npm (node-semver) e especificadores da
// PEP 440. Cobre a sintaxe usada em comandos de instalação e manifestos; o que não for
// entendido devolve null, e quem chama trata como não verificável (falha fechada).
import { compareVersions } from "./versions.js";
const NUM = /^\d+$/;
function isPrerelease(version) {
    return /-|[a-z]/i.test(version.replace(/^v/i, "").split("+")[0] ?? "");
}
function parts(version) {
    return (version
        .replace(/^[v=]+/i, "")
        .split("-")[0]
        ?.split(".") ?? []);
}
function isWildcard(part) {
    return part === undefined || part === "x" || part === "X" || part === "*";
}
/** Converte um termo parcial do npm (`1`, `1.2`, `1.x`) em faixa [mínimo, limite). */
function partialRange(term) {
    const p = parts(term);
    if (p.length === 0 || isWildcard(p[0]))
        return [];
    if (!NUM.test(p[0]))
        return null;
    const major = Number(p[0]);
    if (isWildcard(p[1]))
        return [
            { op: ">=", version: `${major}.0.0-0` },
            { op: "<", version: `${major + 1}.0.0-0` },
        ];
    if (!NUM.test(p[1]))
        return null;
    const minor = Number(p[1]);
    if (isWildcard(p[2])) {
        return [
            { op: ">=", version: `${major}.${minor}.0-0` },
            { op: "<", version: `${major}.${minor + 1}.0-0` },
        ];
    }
    return [{ op: "=", version: term.replace(/^[v=]+/i, "") }];
}
function caret(term) {
    const p = parts(term);
    if (p.length === 0 || !NUM.test(p[0] ?? ""))
        return null;
    const [maj, min, pat] = [Number(p[0]), p[1], p[2]];
    const base = term.replace(/^[v=^]+/i, "");
    const lower = isWildcard(min) ? `${maj}.0.0-0` : isWildcard(pat) ? `${maj}.${min}.0-0` : base;
    let upper;
    if (maj > 0 || isWildcard(min))
        upper = `${maj + 1}.0.0-0`;
    else if (Number(min) > 0 || isWildcard(pat))
        upper = `0.${Number(min) + 1}.0-0`;
    else
        upper = `0.0.${Number(pat) + 1}-0`;
    return [
        { op: ">=", version: lower },
        { op: "<", version: upper },
    ];
}
function tilde(term) {
    const p = parts(term);
    if (p.length === 0 || !NUM.test(p[0] ?? ""))
        return null;
    const maj = Number(p[0]);
    if (isWildcard(p[1]))
        return [
            { op: ">=", version: `${maj}.0.0-0` },
            { op: "<", version: `${maj + 1}.0.0-0` },
        ];
    const min = Number(p[1]);
    const lower = isWildcard(p[2]) ? `${maj}.${min}.0-0` : term.replace(/^[v=~]+/i, "");
    return [
        { op: ">=", version: lower },
        { op: "<", version: `${maj}.${min + 1}.0-0` },
    ];
}
function npmComparators(set) {
    const hyphen = /^\s*(\S+)\s+-\s+(\S+)\s*$/.exec(set);
    if (hyphen?.[1] && hyphen[2]) {
        const low = partialRange(hyphen[1]);
        const high = partialRange(hyphen[2]);
        if (!low || !high)
            return null;
        const lowStart = low[0]?.version ?? "0.0.0-0";
        const highEnd = high.length === 1 ? { op: "<=", version: high[0]?.version ?? "" } : high[1];
        return highEnd ? [{ op: ">=", version: lowStart }, highEnd] : [{ op: ">=", version: lowStart }];
    }
    const out = [];
    const tokens = set
        .trim()
        .replace(/([<>=~^])\s+/g, "$1")
        .split(/\s+/)
        .filter(Boolean);
    for (const token of tokens) {
        const m = /^(<=|>=|<|>|=|\^|~>?|)(.+)$/.exec(token);
        if (!m)
            return null;
        const [, op = "", rest = ""] = m;
        let comps;
        if (op === "^")
            comps = caret(rest);
        else if (op.startsWith("~"))
            comps = tilde(rest);
        else if (op === "" || op === "=")
            comps = partialRange(rest);
        else {
            const p = parts(rest);
            if (isWildcard(p[0]))
                comps = op.startsWith("<") ? [{ op: "<", version: "0.0.0-0" }] : [];
            else
                comps = [{ op: op, version: rest.replace(/^v/i, "") }];
        }
        if (comps === null)
            return null;
        out.push(...comps);
    }
    return out;
}
function satisfies(version, comparators) {
    return comparators.every(({ op, version: target }) => {
        const cmp = compareVersions(version, target);
        switch (op) {
            case "<":
                return cmp < 0;
            case "<=":
                return cmp <= 0;
            case ">":
                return cmp > 0;
            case ">=":
                return cmp >= 0;
            case "=":
                return cmp === 0;
            case "!=":
                return cmp !== 0;
            default:
                return false;
        }
    });
}
function npmMatcher(range) {
    const trimmed = range.trim();
    if (trimmed === "" || trimmed === "*" || trimmed === "latest") {
        return (v) => !isPrerelease(v);
    }
    const sets = [];
    for (const set of trimmed.split("||")) {
        const comps = npmComparators(set);
        if (comps === null)
            return null;
        sets.push(comps);
    }
    // Como no npm, pré-lançamento só entra se a faixa citar um da mesma versão.
    const prereleaseBases = new Set(sets
        .flat()
        .filter((c) => isPrerelease(c.version) && !c.version.endsWith("-0"))
        .map((c) => parts(c.version).join(".")));
    return (version) => {
        if (isPrerelease(version) && !prereleaseBases.has(parts(version).join(".")))
            return false;
        return sets.some((set) => satisfies(version, set));
    };
}
function pep440Matcher(spec) {
    const clauses = spec
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
    if (clauses.length === 0)
        return (v) => !isPrerelease(v);
    const checks = [];
    let allowsPre = false;
    for (const clause of clauses) {
        const m = /^(===|==|!=|~=|<=|>=|<|>)\s*(\S+)$/.exec(clause);
        if (!m)
            return null;
        const [, op = "", target = ""] = m;
        if (isPrerelease(target))
            allowsPre = true;
        if (op === "===") {
            checks.push((v) => v === target);
        }
        else if ((op === "==" || op === "!=") && target.endsWith(".*")) {
            const prefix = target.slice(0, -2);
            const inside = (v) => v === prefix || v.startsWith(`${prefix}.`);
            checks.push(op === "==" ? inside : (v) => !inside(v));
        }
        else if (op === "~=") {
            const p = target.split(".");
            if (p.length < 2)
                return null;
            const prefix = p.slice(0, -1).join(".");
            checks.push((v) => compareVersions(v, target) >= 0 && (v === prefix || v.startsWith(`${prefix}.`)));
        }
        else {
            const map = {
                "==": "=",
                "!=": "!=",
                "<=": "<=",
                ">=": ">=",
                "<": "<",
                ">": ">",
            };
            const comparator = { op: map[op], version: target };
            checks.push((v) => satisfies(v, [comparator]));
        }
    }
    return (version) => (allowsPre || !isPrerelease(version)) && checks.every((check) => check(version));
}
/** Devolve um verificador para a faixa, ou null se a sintaxe não for entendida. */
export function rangeMatcher(ecosystem, range) {
    if (range === undefined)
        return (v) => !isPrerelease(v);
    return ecosystem === "npm" ? npmMatcher(range) : pep440Matcher(range);
}
/** Se a faixa pede uma versão exata (`1.14.1`, `=1.14.1`, `==2.31.0`). */
export function exactVersion(ecosystem, range) {
    if (range === undefined)
        return null;
    const trimmed = range.trim();
    const m = ecosystem === "npm"
        ? /^=?v?(\d+\.\d+\.\d+(?:-[\w.]+)?)$/.exec(trimmed)
        : /^===?\s*([\w.!+-]+)$/.exec(trimmed);
    if (!m?.[1] || (ecosystem === "pypi" && m[1].endsWith(".*")))
        return null;
    return m[1];
}
//# sourceMappingURL=ranges.js.map