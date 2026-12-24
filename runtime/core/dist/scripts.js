// Allowlist de scripts do npm (ADR-0013). Com scripts desligados, só os pacotes da lista
// rodam os scripts depois do install, por `npm rebuild <nome>@<versão>`, e só se
// passaram pela verificação. Os demais ficam sem script, e o veredito avisa quais.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
export function scriptsPlan(nodes, allowlist) {
    const run = [];
    const skipped = [];
    for (const node of nodes) {
        if (node.ecosystem !== "npm" || !node.hasInstallScript)
            continue;
        if (needless().has(node.name))
            continue;
        (allowlist.has(node.name) ? run : skipped).push(`${node.name}@${node.version}`);
    }
    return { run: run.sort(), skipped: skipped.sort() };
}
let cached;
export const defaultScriptsAllowlist = () => lists().run;
/** Pacotes conhecidos em que rodar ou pular o script dá no mesmo. */
const needless = () => lists().needless;
function lists() {
    if (!cached) {
        const dir = join(fileURLToPath(new URL(".", import.meta.url)), "..", "data");
        const file = JSON.parse(readFileSync(join(dir, "scripts-allowlist.json"), "utf8"));
        const names = (needed) => new Set(file.npm.filter((e) => (e.rebuild !== false) === needed).map((e) => e.name));
        cached = { run: names(true), needless: names(false) };
    }
    return cached;
}
//# sourceMappingURL=scripts.js.map