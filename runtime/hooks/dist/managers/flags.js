// Leitura de argumentos no estilo de cada gerenciador. Uma flag desconhecida pode ou não
// levar valor, e disso depende o que é nome de pacote: na dúvida, o comando é negado.
import { isDynamic } from "../shell/ast.js";
import { unreadable } from "../types.js";
export const words = (text) => text.trim().split(/\s+/);
export function parseArgs(args, table, options = {}) {
    const flags = [];
    const positionals = [];
    let i = 0;
    const takeValue = (flag) => {
        const value = args[++i];
        if (value === undefined)
            throw unreadable("unknown_flag", flag);
        return value;
    };
    const long = (written, inline, dashed) => {
        // O npm também aceita os atalhos com dois hífens: `--reg` é `--registry`.
        const known = table.bool.has(written) || table.value.has(written);
        const name = table.npmStyle && !known ? (table.short[written] ?? written) : written;
        if (table.npmStyle) {
            if (table.bool.has(name)) {
                const next = args[i + 1];
                if (inline !== undefined)
                    flags.push({ name, value: inline !== "false" });
                else if (next === "true" || next === "false") {
                    i++;
                    flags.push({ name, value: next === "true" });
                }
                else
                    flags.push({ name, value: true });
                return;
            }
            const negated = name.startsWith("no-") ? name.slice(3) : undefined;
            if (negated && (table.bool.has(negated) || table.value.has(negated))) {
                flags.push({ name: negated, value: inline === "false" });
                return;
            }
            // Registry por escopo: `--@empresa:registry=...`.
            if (/^@[^:]+:registry$/.test(name)) {
                flags.push({ name, value: inline ?? takeValue(dashed) });
                return;
            }
        }
        else if (table.bool.has(name) && inline === undefined) {
            flags.push({ name, value: true });
            return;
        }
        if (!table.value.has(name))
            throw unreadable("unknown_flag", dashed);
        flags.push({ name, value: inline ?? takeValue(dashed) });
    };
    for (; i < args.length; i++) {
        const arg = args[i];
        if (arg === "--") {
            positionals.push(...args.slice(i + 1));
            break;
        }
        if (!arg.startsWith("-") || arg === "-") {
            if (options.stopAtPositional) {
                positionals.push(...args.slice(i));
                break;
            }
            positionals.push(arg);
            continue;
        }
        const eq = arg.indexOf("=");
        const head = eq === -1 ? arg : arg.slice(0, eq);
        const inline = eq === -1 ? undefined : arg.slice(eq + 1);
        if (isDynamic(head))
            throw unreadable("dynamic", arg);
        if (head.startsWith("--")) {
            long(head.slice(2), inline, head);
            continue;
        }
        const letters = head.slice(1);
        const whole = table.short[letters];
        if (whole !== undefined) {
            long(whole, inline, head);
            continue;
        }
        if (table.npmStyle &&
            letters.length > 1 &&
            (table.bool.has(letters) || table.value.has(letters))) {
            long(letters, inline, head);
            continue;
        }
        // Letras juntas: `-gD`, `-qr arquivo`, `-rarquivo`.
        const body = arg.slice(1);
        for (let k = 0; k < body.length; k++) {
            const name = table.short[body[k]];
            if (name === undefined)
                throw unreadable("unknown_flag", arg);
            if (table.bool.has(name)) {
                flags.push({ name, value: true });
                continue;
            }
            const rest = body.slice(k + 1).replace(/^=/, "");
            flags.push({ name, value: rest !== "" ? rest : takeValue(arg) });
            break;
        }
    }
    return { flags, positionals };
}
export const values = (parsed, ...names) => parsed.flags.flatMap((f) => names.includes(f.name) && typeof f.value === "string" ? [f.value] : []);
/** `--help` só imprime a ajuda. */
export const asksHelp = (parsed) => flagOn(parsed, "help") === true || flagOn(parsed, "usage") === true;
/** Valor final de uma flag sem valor, ou undefined se não apareceu. */
export const flagOn = (parsed, name) => {
    const last = parsed.flags.filter((f) => f.name === name).at(-1);
    return last === undefined ? undefined : last.value !== false;
};
//# sourceMappingURL=flags.js.map