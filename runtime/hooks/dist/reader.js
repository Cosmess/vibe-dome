// Leitor de comandos: diz quais instalações um texto de shell faria.
//
// Três respostas possíveis: nada a ver com instalação (passa em silêncio), instalações
// que o core vai avaliar, ou uma negação. O texto que só menciona instalação passa; a
// instalação que o leitor não entende com certeza é negada (ADR-0017).
import { posix, win32 } from "node:path";
import { disablesHooks, effectOf, isClaudeSettings, isOwnPath, isReadOnly, writesFile, } from "./files.js";
import { t } from "./language.js";
import { readNpm, readNpx } from "./managers/npm.js";
import { readPip } from "./managers/pip.js";
import { isUnsupported, readUnsupported } from "./managers/unsupported.js";
import { readUv, readUvx } from "./managers/uv.js";
import { envKey } from "./protected.js";
import { DYN, HOME_MARK, isDynamic, literal, PWD_MARK, ShellSyntaxError, } from "./shell/ast.js";
import { parseBash } from "./shell/bash.js";
import { parseCmd } from "./shell/cmd.js";
import { parsePowerShell } from "./shell/powershell.js";
import { Denied, unreadable, } from "./types.js";
const MAX_NESTING = 12;
export function readCommand(command, options) {
    const reader = new Reader(options);
    reader.text(command, options.shell, { cwd: options.cwd });
    return { installs: reader.installs, denials: reader.denials };
}
const set = (text) => new Set(text.trim().split(/\s+/));
const SHELLS = set("bash sh zsh dash ksh ash fish");
const POWERSHELLS = set("powershell pwsh");
/** Programas para os quais "npm install" é só texto, nome de arquivo ou outro assunto. */
const TEXT = set(`echo printf cat grep egrep fgrep zgrep rg ag ack sed awk gawk head tail less more
  bat ls eza tree which whereis type man help gh glab hg history code cursor vim vi nvim nano
  emacs open touch mkdir rmdir cp mv rm ln tee wc sort uniq tr cut jq yq diff cmp test [ [[ case for
  true false read sleep date pbcopy say curl wget tldr claude vibe-dome sha256sum shasum md5 stat
  file du df ps kill pkill pgrep lsof brew apt apt-get apk dnf yum pacman port snap choco winget scoop
  cargo go gem rustup nvm fnm volta asdf mise
  write-output write-host write-error select-string get-content set-content add-content
  out-file get-command gcm where test-path get-childitem gci dir findstr start-sleep`);
/** Programas que recebem um comando inteiro como texto entre aspas. */
const STRING_RUNNERS = set(`concurrently watch nodemon script su tmux screen parallel entr hyperfine
  start-process saps start invoke-command icm start-job wsl`);
/** Programas que rodam o resto da linha. Valor: flags que levam um valor separado. */
const WRAPPERS = {
    sudo: set("-u -g -h -p -C -D -R -T -r -t -U"),
    doas: set("-u -C"),
    nohup: set("-"),
    time: set("-f -o"),
    command: set("-"),
    builtin: set("-"),
    exec: set("-a"),
    nice: set("-n --adjustment"),
    ionice: set("-c -n"),
    timeout: set("-k -s --kill-after --signal"),
    gtimeout: set("-k -s --kill-after --signal"),
    stdbuf: set("-i -o -e"),
    setsid: set("-"),
    caffeinate: set("-t -w"),
    arch: set("-"),
    winpty: set("-"),
    corepack: set("-"),
    noglob: set("-"),
    busybox: set("-"),
    rtk: set("-"),
};
const INTERPRETERS = /^(?:python[\d.]*w?|pythonw|py|pypy[\d.]*|node|nodejs|ruby|perl|php|tsx|ts-node)$/;
const PYTHON = /^(?:python[\d.]*w?|py|pypy[\d.]*)$/;
const PIP = /^pip[\d.]*$/;
const DECODERS = set("base64 xxd openssl rev gunzip zcat gzip uudecode base32 basenc");
/** `sh -c "$(curl ...)"` equivale a `curl ... | sh`: instalador remoto, que o leitor não vê. */
const FETCHERS = set("curl wget cat");
/** Conteúdo gerado por estas ferramentas é feito para eval, e é o uso normal delas. */
const SAFE_EVAL = set(`ssh-agent direnv pyenv rbenv nodenv fnm brew conda mamba micromamba mise rtx asdf
  starship zoxide opam luarocks thefuck atuin fzf jenv goenv gh kubectl docker docker-machine minikube
  dircolors resize npm-completion register-python-argcomplete dbus-launch keychain gpg-agent volta luaver`);
const INSTALL_VERB = /^(?:install|i|add|ci|in|ins|inst|isntall|exec|x|update|up|upgrade|create|init|sync|run|dlx|tool|pip|clean-install|install-test)$/;
const MENTION = /\b(?:(?:npm|pnpm|yarn|bun|poetry|pipenv|pdm|pip[\d.]*|uv)(?:\.cmd|\.exe)?(?:\s+\S+){0,4}?\s+(?:install|i|add|ci|isntall|exec|x|update|create|init|sync|dlx|tool)\b|(?:npx|uvx|bunx|pnpx|pipx)\s+\S)/i;
/** Chamada que roda outro programa. Só o nome não basta: `import subprocess` é comum. */
const RUNS_PROCESS = /\b(?:subprocess\.\w+|os\.(?:system|popen|exec\w+|spawn\w+)|check_call|check_output|Popen|exec(?:File)?(?:Sync)?|spawn(?:Sync)?|system|shell_exec|passthru|run_module|import_module|execa)\s*\(|\bpip(?:\._internal)?\b.*\bmain\s*\(/;
/** O texto fala de instalar pacote, mesmo com aspas, vírgulas e colchetes no meio. */
const mentionsInstall = (text) => MENTION.test(text.replace(/["'`,()[\]{}]+/g, " "));
/** `expect -c 'spawn vibe-dome allow x'`: um terminal falso para o comando que é da pessoa. */
function protectSelfText(text) {
    const plain = text.replace(/["'`,()[\]{}]+/g, " ");
    const action = /\bvibe-dome\S*(?:\s+-\S+)*\s+(allow|remove)\b/.exec(plain)?.[1];
    if (action)
        throw new Denied("SELF_PROTECTION", "vibe_dome", `vibe-dome ${action}`);
}
/** Última parte do caminho, sem extensão de executável: `C:\x\npm.CMD` → `npm`. */
export function programName(text) {
    const base = text.split(/[/\\]/).at(-1) ?? "";
    return base.toLowerCase().replace(/\.(?:cmd|exe|bat|ps1|com)$/, "");
}
const NO_INPUT = { piped: false, decoded: false };
class Reader {
    installs = [];
    denials = [];
    options;
    path;
    shell = "bash";
    nesting = 0;
    /** Uma variável guarda um comando de instalação ou o nome de um gerenciador. */
    storedCommand = false;
    /** Efeitos dos comandos já lidos sobre o que as próximas instalações leem. */
    effect = {};
    constructor(options) {
        this.options = options;
        this.path = (options.platform ?? process.platform) === "win32" ? win32 : posix;
    }
    /** Lê um texto de shell inteiro. Erro de leitura só importa se o texto fala de instalar. */
    text(source, shell, scope) {
        if (++this.nesting > MAX_NESTING) {
            this.deny(unreadable("syntax", t("comandos aninhados demais", "commands nested too deeply")));
            return;
        }
        const previous = this.shell;
        this.shell = shell;
        try {
            this.script(this.parse(source, shell), scope);
        }
        catch (error) {
            if (!(error instanceof ShellSyntaxError))
                throw error;
            if (mentionsInstall(source))
                this.deny(unreadable("syntax", error.message));
        }
        finally {
            this.shell = previous;
            this.nesting--;
        }
    }
    parse(source, shell) {
        if (shell === "powershell")
            return parsePowerShell(source);
        if (shell === "cmd")
            return parseCmd(source);
        return parseBash(source).script;
    }
    deny(error) {
        const { denial } = error;
        const same = this.denials.some((d) => d.reason === denial.reason && d.detail === denial.detail);
        if (!same)
            this.denials.push({ ...denial, detail: printable(denial.detail) });
    }
    script(script, scope) {
        let input = NO_INPUT;
        script.forEach((item, index) => {
            if (item.op !== "|")
                input = NO_INPUT;
            const inPipe = item.op === "|" || script[index + 1]?.op === "|";
            if (item.node.type === "group") {
                this.script(item.node.body, { ...scope });
                input = { piped: true, decoded: input.decoded };
                return;
            }
            const command = item.node;
            const inner = inPipe ? { ...scope } : scope;
            const before = scope.cwd;
            try {
                this.command(command, inner, input);
            }
            catch (error) {
                if (!(error instanceof Denied))
                    throw error;
                this.deny(error);
            }
            // `cd a || cd b`: não dá para saber em qual das duas ficou.
            if (item.op === "||" && inner.cwd !== before)
                inner.cwd = null;
            input = this.output(command, input);
        });
    }
    /** O que um comando manda para o próximo do pipe, quando dá para saber. */
    output(command, input) {
        const [head, ...args] = command.words.map((w) => w.text);
        const name = programName(head ?? "");
        const decoded = input.decoded || DECODERS.has(name);
        if (name === "echo" || name === "printf" || name === "write-output") {
            const text = args.filter((a) => !/^-[neE]+$/.test(a)).join(" ");
            return { stdin: text.replace(/\\n/g, "\n"), piped: true, decoded };
        }
        if (name === "cat" && args.every((a) => a === "-")) {
            const stdin = heredoc(command) ?? input.stdin;
            return stdin === undefined ? { piped: true, decoded } : { stdin, piped: true, decoded };
        }
        if (command.words.length === 1 && command.words[0]?.quoted && this.shell === "powershell") {
            return { stdin: head ?? "", piped: true, decoded };
        }
        return { piped: true, decoded };
    }
    expand(text, scope) {
        return text.replaceAll(HOME_MARK, this.options.home).replaceAll(PWD_MARK, scope.cwd ?? DYN);
    }
    command(command, scope, input) {
        const all = [
            ...command.assignments.map((a) => a.value),
            ...command.words,
            ...command.redirects.map((r) => r.target),
        ];
        for (const word of all)
            for (const nested of word.nested)
                this.script(nested, { ...scope });
        for (const { name, value } of command.assignments) {
            protectEnv(name, value.text);
            const stored = value.text.replaceAll(DYN, "").trim();
            if (mentionsInstall(stored) || isManager(programName(stored)))
                this.storedCommand = true;
        }
        if (/setenvironmentvariable/i.test(command.words[0]?.text ?? "")) {
            for (const [item] of command.words.flatMap((w) => w.nested)) {
                if (item?.node.type === "command")
                    protectEnv(item.node.words[0]?.text ?? "", "");
            }
        }
        const words = command.words.map((w) => this.expand(w.text, scope));
        const body = heredoc(command);
        const stdin = body === undefined ? input : { stdin: body, piped: true, decoded: false };
        const targets = command.redirects
            .filter((r) => /^(?:&?>|<>)/.test(r.op))
            .map((r) => this.expand(r.target.text, scope));
        const program = programName(words[0] ?? "");
        this.protectFiles(program, words.slice(1), targets, scope, stdin.stdin);
        this.run(words, scope, stdin, command.words);
        this.effect = {
            ...effectOf(program, words.slice(1), targets, stdin.stdin),
            ...this.effect,
        };
    }
    /** Escrita nos arquivos do vibe-dome ou na configuração que o liga. */
    protectFiles(program, args, targets, scope, stdin = "") {
        const { pluginRoot } = this.options;
        const own = (path) => isOwnPath(path, pluginRoot);
        const reads = isReadOnly(program) || (program === "find" && !args.includes("-delete"));
        const touched = reads ? targets : [...targets, ...args];
        const text = [...args, stdin].join(" ");
        const code = INTERPRETERS.test(program);
        // Rodar a CLI do vibe-dome pelo caminho não é escrever nela; protectSelf cuida disso.
        const hit = code ? targets.find(own) : touched.find(own);
        if (hit !== undefined)
            throw new Denied("SELF_PROTECTION", "vibe_dome", hit);
        if (!reads && !code && program !== "" && scope.cwd !== null && own(scope.cwd)) {
            throw new Denied("SELF_PROTECTION", "vibe_dome", program);
        }
        const settings = code ? /\.claude\W+settings/.test(text) : touched.some(isClaudeSettings);
        if (settings && disablesHooks(text)) {
            throw new Denied("SELF_PROTECTION", "vibe_dome", "settings.json");
        }
        if (code && writesFile(text) && /\.vibe-dome\b/.test(text)) {
            throw new Denied("SELF_PROTECTION", "vibe_dome", ".vibe-dome");
        }
        if (program === "claude") {
            const off = args.some((a) => /^(?:disable|uninstall|remove|rm)$/.test(a));
            if ((off && /vibe-dome/.test(text)) || /disableAllHooks/.test(text)) {
                throw new Denied("SELF_PROTECTION", "vibe_dome", "claude plugin");
            }
        }
    }
    /** Classifica um comando já separado em palavras. */
    run(words, scope, input, source = []) {
        const [head, ...args] = words;
        if (head === undefined || head === "")
            return;
        const name = programName(head);
        if (isDynamic(name)) {
            this.dynamicProgram(words);
            return;
        }
        const ctx = this.context(scope);
        if (name === "npm") {
            this.manager(readNpm(args, ctx), scope);
            return;
        }
        if (name === "npx") {
            this.manager(readNpx(args, ctx), scope);
            return;
        }
        if (PIP.test(name)) {
            this.manager(readPip(args, ctx), scope);
            return;
        }
        if (name === "uv") {
            this.manager(readUv(args, ctx), scope);
            return;
        }
        if (name === "uvx") {
            this.manager(readUvx(args, ctx), scope);
            return;
        }
        if (isUnsupported(name)) {
            this.manager(readUnsupported(name, args), scope);
            return;
        }
        if (SHELLS.has(name)) {
            this.shellCall(args, scope, input, source);
            return;
        }
        if (POWERSHELLS.has(name)) {
            this.powershellCall(args, scope, input);
            return;
        }
        if (name === "cmd") {
            this.cmdCall(args, scope);
            return;
        }
        if (INTERPRETERS.test(name)) {
            this.interpreter(name, args, scope, input);
            return;
        }
        if (Object.hasOwn(WRAPPERS, name)) {
            this.wrapper(name, args, scope, input, source);
            return;
        }
        switch (name) {
            case "vibe-dome":
                protectSelf(args);
                return;
            case "env":
                this.env(args, scope, input, source);
                return;
            case "eval":
            case "invoke-expression":
            case "iex":
                this.evalCall(name, args, scope, input, source);
                return;
            case "cd":
            case "pushd":
            case "chdir":
            case "set-location":
            case "sl":
            case "push-location":
                this.changeDir(args, scope);
                return;
            case "popd":
            case "pop-location":
                scope.cwd = null;
                return;
            case "export":
            case "declare":
            case "typeset":
            case "local":
            case "readonly":
            case "set":
            case "setx":
            case "setenv":
            case "set-item":
                exported(args);
                return;
            case "unset":
            case "remove-item":
                for (const arg of args)
                    protectEnv(arg.replace(/^env:\\?/i, ""), undefined);
                return;
            case "alias":
            case "set-alias":
                if (args.some((a) => /\b(?:npm|npx|pip[\d.]*|uv|uvx)\b/.test(a.replace(/^[^=]*=/, "")))) {
                    throw unreadable("wrapper", "alias");
                }
                return;
            case "xargs":
                this.xargs(args, scope, input);
                return;
            case "find":
                this.find(args, scope);
                return;
            case "git":
                this.git(args);
                return;
        }
        if (TEXT.has(name))
            return;
        protectSelfText(args.join(" "));
        this.unknownProgram(name, args, scope);
    }
    context(scope) {
        return { cwd: scope.cwd, resolveDir: (base, dir) => this.resolveDir(base, dir) };
    }
    resolveDir(base, dir) {
        if (isDynamic(dir))
            return null;
        let target = dir.replace(/^~(?=$|[/\\])/, this.options.home);
        if (target.startsWith("~"))
            return null;
        // Git Bash escreve `C:\x` como `/c/x`.
        if (this.path === win32)
            target = target.replace(/^\/([a-zA-Z])(?=\/|$)/, "$1:");
        if (/^[A-Za-z]:$/.test(target))
            target += "\\";
        // `/tmp` e `/home` do Git Bash ficam em pastas que só ele sabe.
        if (this.path === win32 && /^\/(?!\/)/.test(target))
            return null;
        if (this.path.isAbsolute(target))
            return this.path.normalize(target);
        return base === null ? null : this.path.resolve(base, target);
    }
    changeDir(args, scope) {
        const dir = args.filter((a) => !/^(?:-[LPe@]+|-path|-literalpath|\/d|--)$/i.test(a))[0];
        scope.cwd = this.resolveDir(scope.cwd, dir ?? this.options.home);
        if (dir === "-")
            scope.cwd = null;
    }
    manager(reading, scope) {
        for (const install of reading.installs)
            this.installs.push({ ...install, after: this.effect });
        for (const denial of reading.denials)
            this.denials.push(denial);
        if (reading.shell !== undefined)
            this.text(reading.shell, "bash", { ...scope });
        if (reading.run)
            this.run(reading.run, { ...scope }, NO_INPUT);
    }
    /** `$CMD install x`: sem saber o programa, só passa o que não parece instalação. */
    dynamicProgram(words) {
        const verb = words.slice(1, 6).some((w) => /^(?:install|add|ci|i|dlx)$/.test(w));
        const pip = words[1] === "-m" && PIP.test(words[2] ?? "");
        const stored = this.storedCommand && words[0]?.replaceAll(DYN, "") === "";
        if (verb || pip || stored)
            throw unreadable("dynamic", words.join(" "));
    }
    wrapper(name, args, scope, input, source) {
        const valued = WRAPPERS[name];
        // `command -v npm` só pergunta onde está.
        if (name === "command" && /^-[vV]$/.test(args[0] ?? ""))
            return;
        let i = 0;
        while (args[i]?.startsWith("-"))
            i += valued.has(args[i]) ? 2 : 1;
        if (/timeout$/.test(name))
            i++;
        let rest = args.slice(i);
        while (rest[0] !== undefined && /^[A-Za-z_]\w*=/.test(rest[0])) {
            exported([rest[0]]);
            rest = rest.slice(1);
        }
        this.run(rest, scope, input, source);
    }
    env(args, scope, input, source) {
        let i = 0;
        let cleared = false;
        for (; i < args.length; i++) {
            const arg = args[i];
            const eq = arg.indexOf("=");
            if (arg === "-i" || arg === "-" || arg === "--ignore-environment")
                cleared = true;
            else if (arg === "-u" || arg === "--unset")
                protectEnv(args[++i] ?? "", undefined);
            else if (arg.startsWith("--unset="))
                protectEnv(arg.slice(8), undefined);
            else if (arg === "-C" || arg === "--chdir") {
                scope = { cwd: this.resolveDir(scope.cwd, args[++i] ?? "") };
            }
            else if (arg === "-S" || arg === "--split-string") {
                this.text(args.slice(i + 1).join(" "), "bash", { ...scope });
                return;
            }
            else if (arg.startsWith("-"))
                continue;
            else if (eq > 0)
                protectEnv(arg.slice(0, eq), arg.slice(eq + 1));
            else
                break;
        }
        const before = this.installs.length;
        this.run(args.slice(i), scope, input, source);
        // `env -i` apaga as proteções que a sessão ligou.
        if (cleared && this.installs.length > before) {
            throw new Denied("SELF_PROTECTION", "protection", "env -i");
        }
    }
    shellCall(args, scope, input, source) {
        for (let i = 0; i < args.length; i++) {
            const arg = args[i];
            if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(arg)) {
                const text = args[i + 1] ?? "";
                if (opaque(text) && !nestedPrograms(source).every((p) => FETCHERS.has(p))) {
                    throw unreadable("eval", `sh -c ${text}`);
                }
                this.dynamicText(text, "bash", scope);
                return;
            }
            if (/^[-+]o$|^-O$|^--rcfile$|^--init-file$/.test(arg))
                i++;
            else if (arg === "-s" || arg === "-")
                break;
            // `bash script.sh`: o leitor não vê o que há no arquivo (limite documentado).
            else if (!/^[-+]/.test(arg))
                return;
        }
        this.fromStdin(scope, input, "bash");
    }
    fromStdin(scope, input, shell) {
        if (input.decoded)
            throw unreadable("eval", t("conteúdo decodificado para um shell", "decoded content sent to a shell"));
        if (input.stdin !== undefined)
            this.dynamicText(input.stdin, shell, scope);
    }
    /** Texto que vai para outro shell. Se é todo dinâmico, o leitor não vê nada dele. */
    dynamicText(text, shell, scope) {
        this.text(text.replaceAll(HOME_MARK, this.options.home), shell, { ...scope });
    }
    powershellCall(args, scope, input) {
        for (let i = 0; i < args.length; i++) {
            const arg = args[i].toLowerCase();
            if (!/^[-/]/.test(arg)) {
                // Sem -Command, o Windows PowerShell trata o texto como comando; o pwsh, como arquivo.
                if (/\.ps1$/.test(arg))
                    return;
                this.dynamicText(args.slice(i).join(" "), "powershell", scope);
                return;
            }
            const flag = arg.replace(/^[-/]+/, "");
            if (flag !== "" && "encodedcommand".startsWith(flag) && flag !== "ex") {
                throw unreadable("eval", "-EncodedCommand");
            }
            if (flag === "c" || (flag.startsWith("com") && "command".startsWith(flag))) {
                this.dynamicText(args.slice(i + 1).join(" "), "powershell", scope);
                return;
            }
            if (flag !== "" && "file".startsWith(flag))
                return;
            if (/^(?:ex|ep|w|windowstyle|v|version|o|outputformat|in|inputformat|wd|workingdirectory)/.test(flag)) {
                i++;
            }
        }
        this.fromStdin(scope, input, "powershell");
    }
    cmdCall(args, scope) {
        const at = args.findIndex((a) => /^\/{1,2}[ckr]$/i.test(a));
        if (at !== -1)
            this.dynamicText(args.slice(at + 1).join(" "), "cmd", scope);
    }
    evalCall(name, args, scope, input, source) {
        const text = args.filter((a) => a.toLowerCase() !== "-command").join(" ");
        if (text === "") {
            if (name !== "eval")
                this.fromStdin(scope, input, "powershell");
            return;
        }
        if (!isDynamic(text)) {
            // O eval roda no mesmo shell: um `cd` lá dentro vale aqui fora.
            this.text(text, this.shell, scope);
            return;
        }
        const safe = opaque(text) && nestedPrograms(source).every((p) => SAFE_EVAL.has(p));
        if (!safe)
            throw unreadable("eval", `${name} ${text}`);
    }
    interpreter(name, args, scope, input) {
        const python = PYTHON.test(name);
        for (let i = 0; i < args.length; i++) {
            const arg = args[i];
            if (python && /^-[A-Za-z]*m/.test(arg)) {
                const joined = arg.replace(/^-[A-Za-z]*?m/, "");
                const module = joined !== "" ? joined : (args[i + 1] ?? "");
                const rest = args.slice(joined !== "" ? i + 1 : i + 2);
                if (isDynamic(module)) {
                    this.dynamicProgram(["python", ...rest]);
                    return;
                }
                if (/^(?:pip|uv|pipx|poetry|pdm|pipenv|easy_install)$/.test(module)) {
                    this.run([module, ...rest], scope, input);
                    return;
                }
                return;
            }
            const inline = python
                ? /^-[A-Za-z]*c$/.test(arg)
                : /^(?:-e|-p|-pe|-r|--eval|--print)$/.test(arg);
            if (inline) {
                inlineCode(name, args[i + 1] ?? "");
                return;
            }
            if (!python && /^--(?:eval|print)=/.test(arg)) {
                inlineCode(name, arg);
                return;
            }
            if (python && /^-[WX]$/.test(arg))
                i++;
            else if (!python && /^(?:-r|--require|--import|--loader|--env-file)$/.test(arg))
                i++;
            else if (!arg.startsWith("-")) {
                this.scriptFile(name, args.slice(i), scope);
                return;
            }
        }
        if (input.stdin !== undefined)
            inlineCode(name, input.stdin);
    }
    scriptFile(name, args, scope) {
        const [file = "", ...rest] = args;
        if (programName(file) === "setup.py" && rest.some((a) => /^(?:install|develop)$/.test(a))) {
            throw unreadable("wrapper", "setup.py install");
        }
        // `node .../npm-cli.js install x` e a CLI do vibe-dome pelo caminho.
        const cli = /(?:^|[/\\])(npm|npx)-cli\.js$/.exec(file);
        if (cli) {
            this.run([cli[1], ...rest], scope, NO_INPUT);
            return;
        }
        if (/vibe-dome/.test(file))
            protectSelf(rest);
        if (PYTHON.test(name) && /(?:^|[/\\])pip(?:[/\\]__main__\.py)?$/.test(file)) {
            this.run(["pip", ...rest], scope, NO_INPUT);
        }
    }
    xargs(args, scope, input) {
        let i = 0;
        while (args[i]?.startsWith("-"))
            i += /^-[IiLnPsEd]$|^--(?:replace|max)/.test(args[i]) ? 2 : 1;
        const rest = args.slice(i);
        if (rest.length === 0)
            return;
        const known = input.stdin !== undefined && !isDynamic(input.stdin) && !args.some((a) => /^-I/.test(a));
        if (known) {
            this.run([...rest, ...input.stdin.trim().split(/\s+/)], scope, NO_INPUT);
            return;
        }
        if (this.wouldAct(rest, scope))
            throw unreadable("stdin", rest.join(" "));
    }
    find(args, scope) {
        const at = args.findIndex((a) => /^-(?:exec|execdir|ok|okdir)$/.test(a));
        if (at === -1)
            return;
        const rest = args.slice(at + 1).filter((a) => a !== ";" && a !== "+");
        if (this.wouldAct(rest, scope))
            throw unreadable("wrapper", `find ${args[at]}`);
    }
    git(args) {
        const runs = args.includes("foreach") ||
            (args.includes("bisect") && args.includes("run")) ||
            (args.includes("rebase") && args.some((a) => /^(?:-x|--exec)/.test(a))) ||
            args.some((a) => /^alias\.[^=]*=!/.test(a));
        if (runs && mentionsInstall(args.join(" ")))
            throw unreadable("wrapper", "git");
    }
    /** Programa que o leitor não conhece, com uma instalação entre os argumentos. */
    unknownProgram(name, args, scope) {
        for (let i = 0; i < args.length; i++) {
            const arg = args[i];
            if (isDynamic(arg))
                continue;
            const program = programName(arg);
            const next = args.slice(i + 1).find((a) => !a.startsWith("-"));
            const manager = program === "npm" || program === "uv" || PIP.test(program);
            const hidden = (manager && next !== undefined && INSTALL_VERB.test(next)) ||
                (/^(?:npx|uvx)$/.test(program) && next !== undefined) ||
                (isUnsupported(program) && next !== undefined && INSTALL_VERB.test(next));
            if (hidden && this.wouldAct(args.slice(i), scope)) {
                throw unreadable("wrapper", [name, ...args].join(" "));
            }
        }
        if (STRING_RUNNERS.has(name) && mentionsInstall(args.join(" "))) {
            throw unreadable("wrapper", [name, ...args].join(" "));
        }
    }
    /** Lê sem registrar nada, para saber se um pedaço de comando instalaria algo. */
    wouldAct(words, scope) {
        const probe = new Reader(this.options);
        probe.nesting = this.nesting;
        probe.script([
            {
                op: ";",
                node: { type: "command", assignments: [], words: words.map(literal), redirects: [] },
            },
        ], { ...scope });
        return probe.installs.length + probe.denials.length > 0;
    }
}
function heredoc(command) {
    return command.redirects.filter((r) => r.op === "<<" || r.op === "<<<").at(-1)?.target.text;
}
const isManager = (name) => /^(?:npm|npx|uv|uvx)$/.test(name) || PIP.test(name) || isUnsupported(name);
/** Texto que só existe em execução: não há nada nele para ler. */
const opaque = (text) => isDynamic(text) && text.replaceAll(DYN, "").trim() === "";
/** Programa de cada `$(...)`. O que não é um comando único vira "", que nenhuma lista tem. */
function nestedPrograms(source) {
    const programs = source
        .flatMap((w) => w.nested)
        .map((script) => {
        const [item] = script;
        if (script.length !== 1 || item?.node.type !== "command")
            return "";
        return programName(item.node.words[0]?.text ?? "");
    });
    return programs.length > 0 ? programs : [""];
}
function protectEnv(name, value) {
    const protection = envKey(name, value);
    if (protection)
        throw new Denied("SELF_PROTECTION", protection, name);
}
/** `export X=1`, `set X=1`, `setx X 1`, `Set-Item Env:X 1`. */
function exported(args) {
    args.forEach((arg, i) => {
        const m = /^(?:env:\\?)?([\w.@:/-]+)(?:=(.*))?$/is.exec(arg);
        if (m?.[1] && !arg.startsWith("-"))
            protectEnv(m[1], m[2] ?? args[i + 1] ?? "");
    });
}
function protectSelf(args) {
    // Mesma leitura da CLI: `--cwd x allow` também é `allow`.
    const action = args.find((a, i) => !a.startsWith("-") && !/^--(?:cwd|tool)$/.test(args[i - 1] ?? ""));
    if (action === undefined)
        return;
    if (isDynamic(action) || /^(?:allow|remove|init)$/.test(action)) {
        throw new Denied("SELF_PROTECTION", "vibe_dome", `vibe-dome ${action}`);
    }
}
/** `python -c`, `node -e`: não dá para ler a linguagem, só reconhecer que instala. */
function inlineCode(name, code) {
    protectSelfText(code);
    if (mentionsInstall(code) && RUNS_PROCESS.test(code))
        throw unreadable("inline_code", name);
}
/** O detalhe vai para mensagens: sem marcas internas, sem quebra de linha e curto. */
function printable(detail) {
    const text = detail
        .replaceAll(DYN, "$…")
        .replaceAll(HOME_MARK, "~")
        .replaceAll(PWD_MARK, ".")
        // biome-ignore lint/suspicious/noControlCharactersInRegex: remove controle do terminal.
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .trim();
    return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}
//# sourceMappingURL=reader.js.map