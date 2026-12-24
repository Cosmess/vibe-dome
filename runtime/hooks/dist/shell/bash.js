// Leitor de bash/zsh/sh. Cobre o que os agentes escrevem: encadeamento, pipes,
// subshell, aspas, heredoc, substituição de comando e estruturas de controle.
// O corpo de if, for, while, case e função é lido como comando comum: na dúvida se
// vai rodar, o leitor supõe que sim. O que ele não entende vira ShellSyntaxError.
import { DYN, HOME_MARK, PWD_MARK, ShellSyntaxError, } from "./ast.js";
const RESERVED = new Set([
    "if",
    "then",
    "elif",
    "else",
    "fi",
    "while",
    "until",
    "do",
    "done",
    "!",
    "{",
    "}",
    "time",
    "coproc",
]);
const ASSIGNMENT = /^([A-Za-z_]\w*)(?:\[[^\]]*\])?\+?=/;
const MAX_DEPTH = 40;
const NO_CONSTANTS = new Map();
/** Fim do valor de uma constante dentro da palavra; some quando a palavra termina. */
const CONST_END = "\uE003";
const CONSTANT_PASSES = 3;
export function parseBash(source, outer = NO_CONSTANTS) {
    let constants = outer;
    // Uma constante pode usar outra (`S=/tmp/x; D=$S/dist`): repete enquanto aparecer nova.
    for (let pass = 0;; pass++) {
        const script = new BashParser(source, 0, constants).parseAll();
        if (pass === CONSTANT_PASSES)
            return { script, constants };
        const found = new Map(outer);
        collectConstants(script, source, found);
        if (found.size === constants.size)
            return { script, constants };
        constants = found;
    }
}
function collectConstants(script, source, out) {
    for (const { node } of script) {
        if (node.type === "group") {
            collectConstants(node.body, source, out);
            continue;
        }
        for (const { name, value } of node.assignments) {
            const mentions = source.match(new RegExp(`(?<![\\w$])(?<!\\$\\{)${name}(?!\\w)`, "g")) ?? [];
            const fixed = /^[\w@%+=:,./~-]+$/.test(value.text);
            if (fixed && mentions.length === 1 && source.includes(`${name}=`))
                out.set(name, value.text);
            else
                out.delete(name);
        }
    }
}
class BashParser {
    src;
    depth;
    pos = 0;
    heredocs = [];
    constants;
    constructor(source, depth, constants = NO_CONSTANTS) {
        this.constants = constants;
        if (depth > MAX_DEPTH)
            throw new ShellSyntaxError("nested too deeply");
        this.src = source.replace(/\r\n/g, "\n");
        this.depth = depth;
    }
    parseAll() {
        const script = this.list(undefined);
        if (this.heredocs.length > 0)
            throw new ShellSyntaxError("unterminated heredoc");
        return script;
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
            else if (this.starts("\\\n"))
                this.pos += 2;
            else
                return;
        }
    }
    skipComment() {
        while (!this.done && this.peek() !== "\n")
            this.pos++;
    }
    newline() {
        this.pos++;
        const pending = this.heredocs;
        this.heredocs = [];
        for (const heredoc of pending)
            this.readHeredoc(heredoc);
    }
    /** Lê comandos até o fim do texto, ou até `)` ou `;;`, sem consumir o fim. */
    list(end) {
        const items = [];
        let op = ";";
        for (;;) {
            this.skipBlanks();
            if (this.done) {
                if (end === ")")
                    throw new ShellSyntaxError("unterminated parenthesis");
                if (end === ";;")
                    throw new ShellSyntaxError("unterminated case");
                return items;
            }
            const c = this.peek();
            if (c === "#") {
                this.skipComment();
            }
            else if (c === "\n") {
                this.newline();
                if (op !== "&&" && op !== "||" && op !== "|")
                    op = ";";
            }
            else if (c === ")") {
                if (end !== ")")
                    throw new ShellSyntaxError("unexpected closing parenthesis");
                return items;
            }
            else if (c === ";") {
                if (this.peek(1) === ";" || this.peek(1) === "&") {
                    if (end !== ";;")
                        throw new ShellSyntaxError("`;;` outside case");
                    return items;
                }
                this.pos++;
                op = ";";
            }
            else if (c === "&" && this.peek(1) === "&") {
                this.pos += 2;
                op = "&&";
            }
            else if (c === "&" && this.peek(1) !== ">") {
                this.pos++;
                op = "&";
            }
            else if (c === "|") {
                const or = this.peek(1) === "|";
                this.pos += or || this.peek(1) === "&" ? 2 : 1;
                op = or ? "||" : "|";
            }
            else if (this.starts("((") && this.arithmeticCommand(items)) {
                op = ";";
            }
            else if (c === "(") {
                this.pos++;
                const body = this.list(")");
                this.pos++;
                items.push({ op, node: { type: "group", body } });
                op = ";";
                this.trailingRedirects(items);
            }
            else {
                if (end === ";;" && this.atWord("esac"))
                    return items;
                const before = this.pos;
                this.statement(items, op);
                if (this.pos === before)
                    throw new ShellSyntaxError(`unexpected character: ${c}`);
                op = ";";
            }
        }
    }
    /** `((i++))`. Se não fecha como aritmética, são dois subshells: devolve false. */
    arithmeticCommand(items) {
        const saved = this.pos;
        const nested = [];
        this.pos += 2;
        try {
            this.arithmetic(nested);
        }
        catch (error) {
            if (!(error instanceof ShellSyntaxError))
                throw error;
            this.pos = saved;
            return false;
        }
        items.push(pseudo("[[", [{ text: DYN, quoted: false, nested }]));
        return true;
    }
    atWord(word) {
        return this.starts(word) && /^[\s;&|()]?$/.test(this.peek(word.length));
    }
    /** `(...) > arquivo`: vira um comando sem palavras, só com os redirecionamentos. */
    trailingRedirects(items) {
        const redirects = [];
        for (;;) {
            this.skipBlanks();
            const redirect = this.redirect();
            if (!redirect)
                break;
            redirects.push(redirect);
        }
        if (redirects.length > 0) {
            items.push({ op: ";", node: { type: "command", assignments: [], words: [], redirects } });
        }
    }
    statement(items, first) {
        let op = first;
        // Palavras reservadas só separam comandos; o que vem depois é comando.
        for (;;) {
            this.skipBlanks();
            const reserved = [...RESERVED].find((w) => this.atWord(w));
            if (!reserved)
                break;
            this.pos += reserved.length;
            if (op !== "|")
                op = ";";
            this.skipBlanks();
            if (reserved === "}" || reserved === "fi" || reserved === "done") {
                this.trailingRedirects(items);
                return;
            }
        }
        if (this.done || /[\n;&|()#]/.test(this.peek()))
            return;
        if (this.atWord("case")) {
            this.caseStatement(items);
            return;
        }
        if (this.atWord("for") || this.atWord("select")) {
            this.forStatement(items);
            return;
        }
        if (this.starts("[[") && /\s/.test(this.peek(2))) {
            this.testStatement(items);
            return;
        }
        if (this.atWord("function")) {
            this.pos += "function".length;
            this.skipBlanks();
            this.word();
            this.skipFunctionParens();
            return;
        }
        const command = this.command();
        if (command)
            items.push({ op, node: command });
    }
    skipFunctionParens() {
        this.skipBlanks();
        const m = /^\(\s*\)/.exec(this.src.slice(this.pos, this.pos + 20));
        if (!m)
            return false;
        this.pos += m[0].length;
        return true;
    }
    caseStatement(items) {
        this.pos += "case".length;
        this.skipBlanks();
        const subject = this.word();
        if (subject)
            items.push(pseudo("case", [subject]));
        this.skipSpace();
        if (!this.atWord("in"))
            throw new ShellSyntaxError("case without in");
        this.pos += 2;
        for (;;) {
            this.skipSpace();
            if (this.done)
                throw new ShellSyntaxError("unterminated case");
            if (this.atWord("esac")) {
                this.pos += 4;
                return;
            }
            if (this.peek() === "(")
                this.pos++;
            for (;;) {
                this.skipSpace();
                if (this.peek() === ")")
                    break;
                if (this.peek() === "|") {
                    this.pos++;
                    continue;
                }
                const pattern = this.word();
                if (!pattern)
                    throw new ShellSyntaxError("invalid case pattern");
                items.push(pseudo("case", [pattern]));
            }
            this.pos++;
            items.push(...this.list(";;"));
            if (this.starts(";;&"))
                this.pos += 3;
            else if (this.starts(";;") || this.starts(";&"))
                this.pos += 2;
        }
    }
    skipSpace() {
        for (;;) {
            this.skipBlanks();
            if (this.peek() === "\n")
                this.newline();
            else if (this.peek() === "#")
                this.skipComment();
            else
                return;
        }
    }
    forStatement(items) {
        while (/\w/.test(this.peek()))
            this.pos++;
        this.skipBlanks();
        if (this.starts("((")) {
            this.pos += 2;
            const nested = [];
            this.arithmetic(nested);
            items.push(pseudo("for", [{ text: DYN, quoted: false, nested }]));
            return;
        }
        const words = [];
        for (;;) {
            this.skipBlanks();
            const word = this.word();
            if (!word)
                break;
            words.push(word);
        }
        items.push(pseudo("for", words));
    }
    /** `[[ ... ]]`: operadores, parênteses e regex não separam comandos. */
    testStatement(items) {
        this.pos += 2;
        const words = [];
        for (;;) {
            this.skipSpace();
            if (this.done)
                throw new ShellSyntaxError("unterminated [[");
            if (this.atWord("]]")) {
                this.pos += 2;
                items.push(pseudo("[[", words));
                return;
            }
            if (/[()|&<>;]/.test(this.peek())) {
                this.pos++;
                continue;
            }
            const word = this.word();
            if (word)
                words.push(word);
        }
    }
    command() {
        const command = { type: "command", assignments: [], words: [], redirects: [] };
        for (;;) {
            this.skipBlanks();
            const redirect = this.redirect();
            if (redirect) {
                command.redirects.push(redirect);
                continue;
            }
            const start = this.pos;
            if (command.words.length === 0) {
                const assignment = this.assignment();
                if (assignment) {
                    command.assignments.push(assignment);
                    continue;
                }
            }
            const word = this.word();
            if (!word)
                break;
            if (command.words.length === 0 && this.pos > start && this.skipFunctionParens()) {
                // `nome() { ... }`: o corpo é lido como comando comum.
                return undefined;
            }
            command.words.push(word);
        }
        if (command.words.length + command.assignments.length + command.redirects.length === 0) {
            return undefined;
        }
        return command;
    }
    assignment() {
        const m = ASSIGNMENT.exec(this.src.slice(this.pos, this.pos + 300));
        if (!m)
            return undefined;
        this.pos += m[0].length;
        const name = m[1];
        if (this.peek() === "(") {
            this.pos++;
            const nested = [];
            let text = DYN;
            for (;;) {
                this.skipSpace();
                if (this.done)
                    throw new ShellSyntaxError("unterminated array");
                if (this.peek() === ")")
                    break;
                const word = this.word();
                if (!word)
                    throw new ShellSyntaxError("invalid array");
                nested.push(...word.nested);
                text += ` ${word.text}`;
            }
            this.pos++;
            return { name, value: { text, quoted: false, nested } };
        }
        const value = this.word() ?? { text: "", quoted: false, nested: [] };
        return { name, value };
    }
    redirect() {
        const m = /^(?:\d*|\{\w+\})(<<<|<<-|<<|<>|<&|>>|>&|>\||&>>|&>|<(?!\()|>(?!\())/.exec(this.src.slice(this.pos, this.pos + 40));
        if (!m)
            return undefined;
        const op = m[1];
        this.pos += m[0].length;
        this.skipBlanks();
        const before = this.pos;
        const target = this.word();
        if (!target)
            throw new ShellSyntaxError("redirection without target");
        if (op !== "<<" && op !== "<<-")
            return { op, target };
        const raw = this.src.slice(before, this.pos);
        const redirect = {
            op: "<<",
            target: { text: "", quoted: /['"\\]/.test(raw), nested: [] },
        };
        this.heredocs.push({
            redirect,
            delimiter: raw.replace(/['"\\]/g, ""),
            stripTabs: op === "<<-",
        });
        return redirect;
    }
    readHeredoc({ redirect, delimiter, stripTabs }) {
        const lines = [];
        for (;;) {
            // No fim do texto o bash usa o que houver; o leitor só aceita o heredoc vazio.
            if (this.done && lines.length === 0)
                break;
            if (this.done)
                throw new ShellSyntaxError("unterminated heredoc");
            const end = this.src.indexOf("\n", this.pos);
            const stop = end === -1 ? this.src.length : end;
            let line = this.src.slice(this.pos, stop);
            if (stripTabs)
                line = line.replace(/^\t+/, "");
            if (line === delimiter) {
                this.pos = stop;
                // A quebra de linha depois do delimitador fica para outro heredoc na fila.
                if (this.peek() === "\n")
                    this.pos++;
                break;
            }
            // `EOF)` fecha o heredoc dentro de $(...): o bash aceita, com aviso.
            if (line.startsWith(delimiter) && /^\s*\)/.test(line.slice(delimiter.length))) {
                this.pos += line.indexOf(delimiter) + delimiter.length;
                break;
            }
            lines.push(line);
            this.pos = end === -1 ? stop : stop + 1;
        }
        const body = lines.length > 0 ? `${lines.join("\n")}\n` : "";
        if (redirect.target.quoted)
            redirect.target.text = body;
        else {
            const inner = new BashParser(body, this.depth + 1);
            const out = { text: "", quoted: false, nested: [] };
            while (!inner.done)
                inner.doubleQuotedChar(out, false);
            redirect.target.text = out.text;
            redirect.target.nested = out.nested;
        }
    }
    /** Uma palavra, ou undefined se o próximo caractere não começa palavra. */
    word() {
        const word = { text: "", quoted: false, nested: [] };
        const start = this.pos;
        for (;;) {
            if (this.done)
                break;
            const c = this.peek();
            if ((c === "<" || c === ">") && this.peek(1) === "(") {
                this.pos += 2;
                word.nested.push(this.list(")"));
                this.pos++;
                word.text += DYN;
                continue;
            }
            if (/[\s;&|<>)]/.test(c))
                break;
            if (c === "(") {
                // extglob: `!(a|b)`, `@(a|b)`. Fora disso, `(` termina a palavra.
                if (!/[?*+@!]$/.test(word.text))
                    break;
                const close = this.src.indexOf(")", this.pos);
                if (close === -1)
                    throw new ShellSyntaxError("unterminated extglob");
                this.pos = close + 1;
                word.text += DYN;
            }
            else if (c === "\\") {
                if (this.peek(1) === "\n") {
                    this.pos += 2;
                    continue;
                }
                word.text += this.peek(1);
                word.quoted = true;
                this.pos += 2;
            }
            else if (c === "'") {
                const close = this.src.indexOf("'", this.pos + 1);
                if (close === -1)
                    throw new ShellSyntaxError("unterminated single quote");
                word.text += this.src.slice(this.pos + 1, close);
                word.quoted = true;
                this.pos = close + 1;
            }
            else if (c === '"') {
                this.doubleQuoted(word);
            }
            else if (c === "$") {
                this.dollar(word, true);
            }
            else if (c === "`") {
                this.backtick(word);
            }
            else if (c === "{" && /^\{[^{}\s]*(?:,|\.\.)[^{}\s]*\}/.test(this.src.slice(this.pos))) {
                // Expansão de chaves: `{a,b}` vira várias palavras.
                this.pos = this.src.indexOf("}", this.pos) + 1;
                word.text += DYN;
            }
            else {
                word.text += c;
                this.pos++;
            }
        }
        if (word.text.includes(CONST_END)) {
            // Só vale a constante que é a palavra inteira ou o começo de um caminho. Em
            // `"$X"ios`, se X não tiver sido atribuída, o pacote seria outro.
            const whole = new RegExp(`${CONST_END}(?:$|/)`).test(word.text);
            word.text = whole ? word.text.replace(CONST_END, "") : DYN;
        }
        return this.pos === start ? undefined : word;
    }
    doubleQuoted(word) {
        word.quoted = true;
        this.pos++;
        for (;;) {
            if (this.done)
                throw new ShellSyntaxError("unterminated double quote");
            if (this.peek() === '"') {
                this.pos++;
                return;
            }
            this.doubleQuotedChar(word, true);
        }
    }
    doubleQuotedChar(word, quote) {
        const c = this.peek();
        if (c === "\\") {
            const next = this.peek(1);
            this.pos += 2;
            if (next === "\n")
                return;
            if (next === "$" || next === "`" || next === "\\" || (quote && next === '"')) {
                word.text += next;
            }
            else
                word.text += `\\${next}`;
        }
        else if (c === "$")
            this.dollar(word, false);
        else if (c === "`")
            this.backtick(word);
        else {
            word.text += c;
            this.pos++;
        }
    }
    backtick(word) {
        let inner = "";
        this.pos++;
        for (;;) {
            if (this.done)
                throw new ShellSyntaxError("unterminated backtick");
            const c = this.peek();
            if (c === "`")
                break;
            if (c === "\\" && /[`\\$]/.test(this.peek(1))) {
                inner += this.peek(1);
                this.pos += 2;
            }
            else {
                inner += c;
                this.pos++;
            }
        }
        this.pos++;
        word.nested.push(new BashParser(inner, this.depth + 1, this.constants).parseAll());
        word.text += DYN;
    }
    dollar(word, bare) {
        const next = this.peek(1);
        if (next === "(" && this.peek(2) === "(") {
            const saved = this.pos;
            this.pos += 3;
            const nested = [];
            try {
                this.arithmetic(nested);
                word.nested.push(...nested);
                word.text += DYN;
                return;
            }
            catch {
                // `$((cmd); cmd)`: não é aritmética, é subshell dentro da substituição.
                this.pos = saved;
            }
        }
        if (next === "(") {
            this.pos += 2;
            const pending = this.heredocs;
            this.heredocs = [];
            word.nested.push(this.list(")"));
            if (this.heredocs.length > 0)
                throw new ShellSyntaxError("unterminated heredoc");
            this.heredocs = pending;
            this.pos++;
            word.text += DYN;
        }
        else if (/^\$\{(?:HOME|PWD)\}/.test(this.src.slice(this.pos, this.pos + 8))) {
            word.text += this.peek(2) === "H" ? HOME_MARK : PWD_MARK;
            this.pos = this.src.indexOf("}", this.pos) + 1;
        }
        else if (/^\$\{[A-Za-z_]\w*\}/.test(this.src.slice(this.pos, this.pos + 200))) {
            const close = this.src.indexOf("}", this.pos);
            const name = this.src.slice(this.pos + 2, close);
            this.pos = close + 1;
            this.variable(word, name);
        }
        else if (next === "{") {
            this.pos += 2;
            this.parameter(word);
            word.text += DYN;
        }
        else if (bare && next === "'") {
            this.pos += 2;
            this.ansiC(word);
        }
        else if (bare && next === '"') {
            this.pos++;
            this.doubleQuoted(word);
        }
        else {
            const m = /^\$(?:[A-Za-z_]\w*|[\d@*#?$!-])/.exec(this.src.slice(this.pos, this.pos + 200));
            if (m) {
                this.pos += m[0].length;
                // HOME e PWD o leitor resolve; o resto, se for constante.
                if (m[0] === "$HOME")
                    word.text += HOME_MARK;
                else if (m[0] === "$PWD")
                    word.text += PWD_MARK;
                else
                    this.variable(word, m[0].slice(1));
            }
            else {
                word.text += "$";
                this.pos++;
            }
        }
    }
    variable(word, name) {
        const value = this.constants.get(name);
        const leading = word.text === "" || /^--?[\w-]+=$/.test(word.text);
        word.text += value !== undefined && leading ? value + CONST_END : DYN;
    }
    /** `${...}`: consome até a chave que fecha, coletando os comandos de dentro. */
    parameter(word) {
        const sink = { text: "", quoted: false, nested: word.nested };
        for (;;) {
            if (this.done)
                throw new ShellSyntaxError("unterminated ${");
            const c = this.peek();
            if (c === "}") {
                this.pos++;
                return;
            }
            if (c === "'") {
                const close = this.src.indexOf("'", this.pos + 1);
                this.pos = close === -1 ? this.pos + 1 : close + 1;
            }
            else if (c === '"')
                this.doubleQuoted(sink);
            else
                this.doubleQuotedChar(sink, true);
        }
    }
    /** `((...))` e `$((...))`, já depois da abertura. */
    arithmetic(nested) {
        const sink = { text: "", quoted: false, nested };
        let depth = 0;
        for (;;) {
            if (this.done)
                throw new ShellSyntaxError("unterminated arithmetic");
            const c = this.peek();
            if (c === ")") {
                if (depth === 0) {
                    if (this.peek(1) !== ")")
                        throw new ShellSyntaxError("not arithmetic");
                    this.pos += 2;
                    return;
                }
                depth--;
                this.pos++;
            }
            else if (c === "(") {
                depth++;
                this.pos++;
            }
            else
                this.doubleQuotedChar(sink, true);
        }
    }
    ansiC(word) {
        word.quoted = true;
        const simple = {
            n: "\n",
            t: "\t",
            r: "\r",
            a: "\x07",
            b: "\b",
            e: "\x1b",
            E: "\x1b",
            f: "\f",
            v: "\v",
        };
        for (;;) {
            if (this.done)
                throw new ShellSyntaxError("unterminated $'");
            const c = this.peek();
            if (c === "'") {
                this.pos++;
                return;
            }
            if (c !== "\\") {
                word.text += c;
                this.pos++;
                continue;
            }
            const m = /^\\(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|U([0-9a-fA-F]{1,6})|([0-7]{1,3}))/.exec(this.src.slice(this.pos, this.pos + 9));
            if (m) {
                const hex = m[1] ?? m[2] ?? m[3];
                const code = hex ? Number.parseInt(hex, 16) : Number.parseInt(m[4], 8);
                word.text += code <= 0x10ffff ? String.fromCodePoint(code) : DYN;
                this.pos += m[0].length;
            }
            else {
                const next = this.peek(1);
                word.text += next === "c" ? DYN : (simple[next] ?? next);
                this.pos += 2;
            }
        }
    }
}
/** Estrutura de controle: guarda as palavras (e os comandos dentro delas) sem executar. */
function pseudo(name, words) {
    const head = { text: name, quoted: true, nested: [] };
    return {
        op: ";",
        node: { type: "command", assignments: [], words: [head, ...words], redirects: [] },
    };
}
//# sourceMappingURL=bash.js.map