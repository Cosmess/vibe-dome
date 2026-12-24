// Entrada dos hooks: lê o evento pela entrada padrão e imprime a resposta. Chamado pelo
// launcher do plugin, que já conferiu a versão do Node.
import { homedir } from "node:os";
import { join } from "node:path";
import { detectLanguage, savedLanguage, saveLanguage, setLanguage } from "../language.js";
import { postToolUse } from "./post-tool-use.js";
import { preToolUse } from "./pre-tool-use.js";
import { sessionStart } from "./session-start.js";
const EVENTS = {
    "pre-tool-use": (input) => preToolUse(input),
    "post-tool-use": (input) => postToolUse(input),
    "session-start": () => sessionStart(),
};
/** A sessão nova detecta e grava; os outros hooks só leem, para não atrasar cada comando. */
function chooseLanguage(event) {
    const home = homedir();
    const stateDir = join(home, ".vibe-dome");
    const saved = event === "session-start" ? undefined : savedLanguage(stateDir);
    const language = saved ?? detectLanguage({ env: process.env, home });
    setLanguage(language);
    if (saved === undefined)
        saveLanguage(stateDir, language);
}
export async function main(event) {
    const handle = EVENTS[event ?? ""];
    if (!handle)
        throw new Error(`evento desconhecido: ${event}`);
    chooseLanguage(event);
    const chunks = [];
    for await (const chunk of process.stdin)
        chunks.push(chunk);
    const output = await handle(Buffer.concat(chunks).toString("utf8"));
    // Espera a escrita terminar antes de sair: conexões abertas não seguram o processo.
    if (output !== "")
        await new Promise((done) => process.stdout.write(output, () => done()));
    process.exit(0);
}
//# sourceMappingURL=bin.js.map