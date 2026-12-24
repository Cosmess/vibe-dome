// Base local: pacotes populares, maliciosos e nomes de import (packages/core/data).
//
// Funciona sem rede. Gerada por scripts/update-base.ts e versionada no repositório.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalName, skeleton, splitScope } from "../names.js";
import { versionMatchesToken } from "../versions.js";
/** Se a versão está coberta pelo registro de malware. Sem versão, só o pacote inteiro. */
export function isMaliciousVersion(match, version) {
    if (match.whole)
        return true;
    if (version === undefined)
        return false;
    return match.versions.some((token) => versionMatchesToken(version, token));
}
export function buildPopularIndex(ecosystem, file) {
    const entries = file.entries.map(([name, downloads]) => {
        const canonical = canonicalName(ecosystem, name);
        const split = ecosystem === "npm" ? splitScope(canonical) : { scope: null, name: canonical };
        return {
            name,
            canonical,
            scope: split.scope,
            bare: split.name,
            skeleton: skeleton(split.name),
            downloads,
        };
    });
    const byName = new Map(entries.map((e) => [e.canonical, e]));
    const scopes = new Set(entries.flatMap((e) => (e.scope ? [e.scope] : [])));
    return {
        period: file.period,
        entries,
        get: (name) => byName.get(canonicalName(ecosystem, name)),
        scopes,
    };
}
export function parseMalicious(text) {
    const out = new Map();
    for (const line of text.split("\n")) {
        if (line === "" || line.startsWith("#"))
            continue;
        const [name, versions] = line.split("\t");
        if (!name)
            continue;
        out.set(name, versions
            ? { whole: false, versions: versions.split(",").filter(Boolean) }
            : { whole: true, versions: [] });
    }
    return out;
}
export function createLocalBase(data) {
    const popular = new Map();
    const malicious = new Map();
    const imports = new Map(data.importNames.pypi.map((e) => [canonicalName("pypi", e.import), e]));
    return {
        popular(ecosystem) {
            let index = popular.get(ecosystem);
            if (!index) {
                index = buildPopularIndex(ecosystem, data.popular[ecosystem]);
                popular.set(ecosystem, index);
            }
            return index;
        },
        malicious(ecosystem, name) {
            let map = malicious.get(ecosystem);
            if (!map) {
                map = parseMalicious(data.malicious[ecosystem]);
                malicious.set(ecosystem, map);
            }
            return map.get(canonicalName(ecosystem, name)) ?? null;
        },
        importName(ecosystem, name) {
            if (ecosystem !== "pypi")
                return null;
            return imports.get(canonicalName("pypi", name)) ?? null;
        },
    };
}
const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "data");
let defaultBase;
/** Base embarcada no pacote, carregada sob demanda e uma vez por processo. */
export function defaultLocalBase() {
    if (defaultBase)
        return defaultBase;
    const read = (file) => readFileSync(join(DATA_DIR, file), "utf8");
    const lazy = (load) => {
        let value;
        return () => {
            value ??= load();
            return value;
        };
    };
    const popularNpm = lazy(() => JSON.parse(read("popular-npm.json")));
    const popularPypi = lazy(() => JSON.parse(read("popular-pypi.json")));
    const maliciousNpm = lazy(() => read("malicious-npm.txt"));
    const maliciousPypi = lazy(() => read("malicious-pypi.txt"));
    const data = {
        popular: {
            get npm() {
                return popularNpm();
            },
            get pypi() {
                return popularPypi();
            },
        },
        malicious: {
            get npm() {
                return maliciousNpm();
            },
            get pypi() {
                return maliciousPypi();
            },
        },
        importNames: JSON.parse(read("import-names.json")),
    };
    defaultBase = createLocalBase(data);
    return defaultBase;
}
//# sourceMappingURL=local-base.js.map