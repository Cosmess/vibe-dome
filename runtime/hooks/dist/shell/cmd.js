// Leitor do cmd.exe, só para o texto de `cmd /c "..."`: aspas duplas e os separadores
// `&`, `&&`, `|` e `||`. `%X%` só existe em execução e vira DYN; `^` é escape.
import { DYN, ShellSyntaxError } from "./ast.js";
const emptyCommand = () => ({
    type: "command",
    assignments: [],
    words: [],
    redirects: [],
});
export function parseCmd(source) {
    const items = [];
    let op = ";";
    let command = emptyCommand();
    let word;
    const endWord = () => {
        if (word)
            command.words.push(word);
        word = undefined;
    };
    const endCommand = (next) => {
        endWord();
        if (command.words.length > 0)
            items.push({ op, node: command });
        command = emptyCommand();
        op = next;
    };
    for (let i = 0; i < source.length; i++) {
        const c = source[i];
        if (/[\r\n()]/.test(c))
            endCommand(";");
        else if (c === "&" || c === "|") {
            const double = source[i + 1] === c;
            if (double)
                i++;
            endCommand(c === "&" ? (double ? "&&" : ";") : double ? "||" : "|");
        }
        else if (/[\s,;]/.test(c))
            endWord();
        else {
            word ??= { text: "", quoted: false, nested: [] };
            if (c === '"') {
                const close = source.indexOf('"', i + 1);
                if (close === -1)
                    throw new ShellSyntaxError("unterminated quote");
                word.text += source.slice(i + 1, close).replace(/%[^%\s]+%/g, DYN);
                word.quoted = true;
                i = close;
            }
            else if (c === "%" && /^%[^%\s]+%/.test(source.slice(i))) {
                word.text += DYN;
                i = source.indexOf("%", i + 1);
            }
            else if (c === "^") {
                i++;
                word.text += source[i] ?? "";
            }
            else
                word.text += c;
        }
    }
    endCommand(";");
    return items;
}
//# sourceMappingURL=cmd.js.map