// O que o leitor entrega a quem decide: as instalações que o comando faria e as
// negações que nem precisam do core (SPEC, "Códigos do hook").
export const HOOK_REASON_CODES = [
    "SELF_PROTECTION",
    "UNSUPPORTED_MANAGER",
    "PRIVATE_REGISTRY",
    "UNPARSEABLE",
];
/** Interrompe a leitura de um comando com uma negação. */
export class Denied extends Error {
    denial;
    constructor(code, reason, detail) {
        super(`${code}: ${reason}: ${detail}`);
        this.denial = { code, reason, detail };
    }
}
export const unreadable = (reason, detail) => new Denied("UNPARSEABLE", reason, detail);
//# sourceMappingURL=types.js.map