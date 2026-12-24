// Exceções abertas pela pessoa com `vibe-dome allow` (ADR-0021). Cada uma vale para um
// pacote numa versão exata. Arquivo ilegível ou entrada estranha não libera nada.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalName } from "../../core/dist/index.js";
const fileIn = (stateDir) => join(stateDir, "exceptions.json");
function isException(value) {
    if (typeof value !== "object" || value === null)
        return false;
    const e = value;
    return ((e.ecosystem === "npm" || e.ecosystem === "pypi") &&
        [e.name, e.version, e.reason, e.createdAt].every((v) => typeof v === "string" && v !== ""));
}
export function readExceptions(stateDir) {
    try {
        const data = JSON.parse(readFileSync(fileIn(stateDir), "utf8"));
        return Array.isArray(data) ? data.filter(isException) : [];
    }
    catch {
        return [];
    }
}
export function exceptionsFrom(stateDir) {
    const all = readExceptions(stateDir);
    return (ecosystem, name) => all
        .filter((e) => e.ecosystem === ecosystem && canonicalName(ecosystem, e.name) === name)
        .map((e) => e.version);
}
/** Grava a exceção; a do mesmo pacote e versão é substituída. */
export function addException(stateDir, added) {
    const key = (e) => `${e.ecosystem} ${canonicalName(e.ecosystem, e.name)} ${e.version}`;
    const kept = readExceptions(stateDir).filter((e) => key(e) !== key(added));
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    // Troca de uma vez: o hook nunca lê o arquivo pela metade.
    const temporary = `${fileIn(stateDir)}.${process.pid}`;
    writeFileSync(temporary, `${JSON.stringify([...kept, added], null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, fileIn(stateDir));
}
//# sourceMappingURL=exceptions.js.map