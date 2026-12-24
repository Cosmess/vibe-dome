// Leitor de PowerShell. No Windows sem Git Bash, é o shell que o Claude Code usa.
//
// Cobre comandos nativos encadeados, aspas, crase, here-string, `$env:X = ...`, blocos
// e subexpressões. Blocos `{ }` e parênteses são lidos como comandos: na dúvida se
// vão rodar, o leitor supõe que sim.
import { DYN, HOME_MARK, PWD_MARK, ShellSyntaxError, } from "./ast.js";
const MAX_DEPTH = 40;
const SINGLE = /['\u2018\u2019]/;
const DOUBLE = /["\u201c\u201d]/;
export function parsePowerShell(source) {
    return new PowerShellParser(source).parseAll();
}
const emptyCommand = () => ({
    type: "command",
    assignments: [],
    words: [],
    redirects: [],
});
class PowerShellParser {
    src;
    pos = 0;
    depth = 0;
    constructor(source) {
        this.src = source.replace(/\r\n/g, "\n");
    }
    parseAll() {
        return this.list(undefined);
    }
    peek(offset = 0) {
        return this.src[this.pos + offset] ?? "";
    }
    starts(text) {
        return this.src.startsWith(text, this.pos);
    }
    get done() {
        return this.pos >= this.src.length;
    }
    skipBlanks() {
        for (;;) {
            if (this.peek() === " " || this.peek() === "\t")
                this.pos++;
            else if (this.starts("`\n"))
                this.pos += 2;
            else if (this.starts("<#")) {
                const close = this.src.indexOf("#>", this.pos);
                if (close === -1)
                    throw new ShellSyntaxError("unterminated comment");
                this.pos = close + 2;
            }
            else
                return;
        }
    }
    list(end) {
        if (++this.depth > MAX_DEPTH)
            throw new ShellSyntaxError("nested too deeply");
        const items = [];
        let op = ";";
        for (;;) {
            this.skipBlanks();
            if (this.done) {
                if (end)
                    throw new ShellSyntaxError(`${end} missing`);
                break;
            }
            const c = this.peek();
            if (c === end)
                break;
            if (c === "#") {
                while (!this.done && this.peek() !== "\n")
                    this.pos++;
            }
            else if (c === "\n" || c === ";" || c === ",") {
                this.pos++;
                if (c === ";")
                    op = ";";
            }
            else if (this.starts("&&") || this.starts("||")) {
                op = c === "&" ? "&&" : "||";
                this.pos += 2;
            }
            else if (c === "|") {
                this.pos++;
                op = "|";
            }
            else if (c === "&") {
                // Operador de chamada (`& "npm" install`) ou `&` de segundo plano: só separa.
                this.pos++;
            }
            else {
                const before = this.pos;
                const command = this.command();
                if (this.pos === before)
                    throw new ShellSyntaxError(`unexpected character: ${c}`);
                items.push({ op, node: command });
                op = ";";
            }
        }
        this.depth--;
        return items;
    }
    command() {
        const command = emptyCommand();
        if (/^\.\s/.test(this.src.slice(this.pos, this.pos + 2)))
            this.pos++;
        const variable = /^\$\{?(?:(env):)?([\w:]+)\}?\s*[+?]*=(?!=)/i.exec(this.src.slice(this.pos, this.pos + 300));
        if (variable) {
            this.pos += variable[0].length;
            this.skipBlanks();
            const statement = this.done || /[\n;)}]/.test(this.peek()) ? undefined : this.command();
            if (!variable[1])
                return statement ?? command;
            // `$env:X = valor`: o valor é uma expressão, mas `$env:X = (npm i y)` também roda.
            const value = statement?.words[0] ?? { text: "", quoted: false, nested: [] };
            command.assignments.push({ name: variable[2], value });
            return command;
        }
        for (;;) {
            this.skipBlanks();
            const redirect = /^[\d*]?(>>|>)(&\d)?/.exec(this.src.slice(this.pos, this.pos + 8));
            if (redirect) {
                this.pos += redirect[0].length;
                if (redirect[2])
                    continue;
                this.skipBlanks();
                const target = this.word();
                if (!target)
                    throw new ShellSyntaxError("redirection without target");
                command.redirects.push({ op: redirect[1], target });
                continue;
            }
            if (this.peek() === ",") {
                // Vírgula solta separa itens de uma lista: `'a', 'b'`.
                this.pos++;
                while (/\s/.test(this.peek()))
                    this.pos++;
                continue;
            }
            const word = this.word();
            if (!word)
                break;
            command.words.push(word);
        }
        return command;
    }
    word() {
        const word = { text: "", quoted: false, nested: [] };
        const start = this.pos;
        while (!this.done) {
            const c = this.peek();
            if (/[\s;|,)}&]/.test(c) || (c === ">" && this.pos > start))
                break;
            if (this.starts("`\n"))
                break;
            if (c === "`") {
                word.text += this.peek(1);
                word.quoted = true;
                this.pos += 2;
            }
            else if (this.starts("@'\n") || this.starts('@"\n')) {
                this.hereString(word);
            }
            else if (SINGLE.test(c)) {
                this.single(word);
            }
            else if (DOUBLE.test(c)) {
                this.double(word);
            }
            else if (c === "$") {
                this.dollar(word);
            }
            else if (c === "(" || c === "{" || this.starts("@(") || this.starts("@{")) {
                if (c === "@")
                    this.pos++;
                const close = this.peek() === "(" ? ")" : "}";
                this.pos++;
                word.nested.push(this.list(close));
                this.pos++;
                word.text += DYN;
            }
            else {
                word.text += c;
                this.pos++;
            }
        }
        return this.pos === start ? undefined : word;
    }
    hereString(word) {
        const quote = this.peek(1);
        const close = this.src.indexOf(`\n${quote}@`, this.pos + 2);
        if (close === -1)
            throw new ShellSyntaxError("unterminated here-string");
        const body = this.src.slice(this.pos + 3, Math.max(close, this.pos + 3));
        word.quoted = true;
        if (quote === "'")
            word.text += body;
        else {
            const inner = new PowerShellParser(body);
            while (!inner.done)
                inner.doubleChar(word);
        }
        this.pos = close + 3;
    }
    single(word) {
        word.quoted = true;
        this.pos++;
        for (;;) {
            if (this.done)
                throw new ShellSyntaxError("unterminated single quote");
            if (SINGLE.test(this.peek())) {
                if (!SINGLE.test(this.peek(1)))
                    break;
                this.pos++;
            }
            word.text += this.peek();
            this.pos++;
        }
        this.pos++;
    }
    double(word) {
        word.quoted = true;
        this.pos++;
        for (;;) {
            if (this.done)
                throw new ShellSyntaxError("unterminated double quote");
            if (DOUBLE.test(this.peek())) {
                if (!DOUBLE.test(this.peek(1)))
                    break;
                word.text += '"';
                this.pos += 2;
            }
            else
                this.doubleChar(word);
        }
        this.pos++;
    }
    doubleChar(word) {
        const c = this.peek();
        if (c === "`") {
            const next = this.peek(1);
            word.text += next === "n" ? "\n" : next === "t" ? "\t" : next;
            this.pos += 2;
        }
        else if (c === "$")
            this.dollar(word);
        else {
            word.text += c;
            this.pos++;
        }
    }
    dollar(word) {
        if (this.peek(1) === "(") {
            this.pos += 2;
            word.nested.push(this.list(")"));
            this.pos++;
            word.text += DYN;
            return;
        }
        const m = /^\$(?:\{([^}]+)\}|((?:env:)?\w+)|[$?^])/i.exec(this.src.slice(this.pos, this.pos + 200));
        if (!m) {
            word.text += "$";
            this.pos++;
            return;
        }
        this.pos += m[0].length;
        const name = (m[1] ?? m[2] ?? "").toLowerCase();
        if (name === "home" || name === "env:userprofile" || name === "env:home") {
            word.text += HOME_MARK;
        }
        else if (name === "pwd")
            word.text += PWD_MARK;
        else
            word.text += DYN;
    }
}
//# sourceMappingURL=powershell.js.map