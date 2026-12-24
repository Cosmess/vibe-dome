// Leitura de um pedido de pacote como o usuário escreve no comando: `axios@^1`,
// `@types/node@22`, `github:a/b`, `requests>=2.31`, `flask[async]==3.1`, `x @ https://...`.
// Usado pela CLI e pelo hook. Pedido que não dá para ler com certeza é erro: quem chama
// decide (a CLI sai com 2; o hook nega com UNPARSEABLE).
export class SpecError extends Error {
}
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/i;
const PY_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
function npmSpec(text) {
    const request = (name, source, range) => {
        const out = { ecosystem: "npm", name, source };
        if (range !== undefined && range !== "")
            out.range = range;
        return out;
    };
    if (/^(git\+|git:|github:|gitlab:|bitbucket:|gist:)/.test(text))
        return request(text, "git");
    if (/^https?:\/\//.test(text))
        return request(text, "url");
    if (/^(file:|\.{1,2}[/\\]|[/\\~]|[A-Za-z]:[/\\])/.test(text) ||
        /\.(tgz|tar\.gz|tar)$/.test(text)) {
        return request(text, "file");
    }
    // `usuario/repositorio` sem escopo é atalho do GitHub.
    if (!text.startsWith("@") && /^[\w.-]+\/[\w.-]+(#.*)?$/.test(text))
        return request(text, "git");
    const at = text.indexOf("@", 1);
    const name = at === -1 ? text : text.slice(0, at);
    const range = at === -1 ? undefined : text.slice(at + 1);
    if (!NPM_NAME.test(name))
        throw new SpecError(`invalid npm package name: ${text}`);
    if (range?.startsWith("npm:")) {
        // Alias: `x@npm:y@1` instala `y`.
        const target = npmSpec(range.slice(4));
        if (target.source !== "registry")
            throw new SpecError(`invalid alias: ${text}`);
        return target;
    }
    if (range !== undefined && /^(git\+|git:|github:|https?:|file:)/.test(range)) {
        return request(text, range.startsWith("file:") ? "file" : range.startsWith("http") ? "url" : "git");
    }
    if (range !== undefined && /[/\\:]/.test(range))
        throw new SpecError(`invalid version: ${text}`);
    return request(name, "registry", range);
}
function pypiSpec(text) {
    const request = (name, source, range) => {
        const out = { ecosystem: "pypi", name, source };
        if (range !== undefined && range !== "")
            out.range = range;
        return out;
    };
    if (/^(git\+|hg\+|svn\+|bzr\+)/.test(text))
        return request(text, "git");
    if (/^https?:\/\//.test(text))
        return request(text, "url");
    const withoutMarker = (text.split(";")[0] ?? "").trim();
    const direct = /^([^@\s[]+)\s*(?:\[[^\]]*\])?\s*@\s*(\S+)$/.exec(withoutMarker);
    if (direct?.[1] && direct[2]) {
        const url = direct[2];
        const source = /^(git\+|hg\+|svn\+|bzr\+)/.test(url)
            ? "git"
            : url.startsWith("file:")
                ? "file"
                : "url";
        return request(direct[1], source);
    }
    if (/^(file:|\.{1,2}[/\\]|[/\\~]|[A-Za-z]:[/\\])/.test(text) ||
        /\.(whl|tar\.gz|zip)$/.test(text)) {
        return request(text, "file");
    }
    const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[([^\]]*)\])?\s*(.*)$/.exec(withoutMarker);
    const name = m?.[1];
    const extras = (m?.[2] ?? "").split(",").flatMap((e) => (e.trim() === "" ? [] : [e.trim()]));
    const range = (m?.[3] ?? "").replace(/\s+/g, "");
    if (!name || !PY_NAME.test(name))
        throw new SpecError(`invalid PyPI package name: ${text}`);
    if (range !== "" && !/^(?:(?:===|==|!=|~=|<=|>=|<|>)[\w.*+!-]+,?)+$/.test(range)) {
        throw new SpecError(`invalid version specifier: ${text}`);
    }
    if (extras.some((e) => !PY_NAME.test(e)))
        throw new SpecError(`invalid extra: ${text}`);
    const out = request(name, "registry", range.replace(/,$/, ""));
    if (extras.length > 0)
        out.extras = extras;
    return out;
}
export function parseSpec(ecosystem, text) {
    const trimmed = text.trim();
    if (trimmed === "")
        throw new SpecError("empty request");
    if (/[\r\n]/.test(trimmed))
        throw new SpecError("request with a line break");
    return ecosystem === "npm" ? npmSpec(trimmed) : pypiSpec(trimmed);
}
//# sourceMappingURL=spec.js.map