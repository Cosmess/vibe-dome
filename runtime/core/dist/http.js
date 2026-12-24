// HTTP com prazo, cache e validação, sobre um `fetch` injetável (os testes usam fixtures).
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
/** Rede indisponível, recusada ou fora do prazo: o core cai no modo offline (ADR-0012). */
export class NetworkError extends Error {
    name = "NetworkError";
}
/** Resposta inesperada (status ou formato): o core nega com UNVERIFIABLE. */
export class MalformedResponseError extends Error {
    name = "MalformedResponseError";
}
export class MemoryCache {
    entries = new Map();
    now;
    constructor(now = Date.now) {
        this.now = now;
    }
    get(key) {
        const entry = this.entries.get(key);
        if (!entry || entry.expires <= this.now())
            return undefined;
        return entry.value;
    }
    set(key, value, ttlMs) {
        this.entries.set(key, { value, expires: this.now() + ttlMs });
    }
}
const MAX_TTL = 24 * 3_600_000;
/** Cache em disco em `~/.vibe-dome/cache`, um arquivo por chave. Erros viram cache vazio. */
export class DiskCache {
    dir;
    now;
    swept = false;
    constructor(dir = join(homedir(), ".vibe-dome", "cache"), now = Date.now) {
        this.dir = dir;
        this.now = now;
    }
    path(key) {
        return join(this.dir, `${createHash("sha256").update(key).digest("hex")}.json`);
    }
    get(key) {
        try {
            const entry = JSON.parse(readFileSync(this.path(key), "utf8"));
            if (entry.key !== key || entry.expires <= this.now())
                return undefined;
            return entry.value;
        }
        catch {
            return undefined;
        }
    }
    /** Apaga o que venceu: nenhuma resposta vale mais que MAX_TTL. */
    sweep() {
        if (this.swept)
            return;
        this.swept = true;
        for (const name of readdirSync(this.dir)) {
            const file = join(this.dir, name);
            try {
                if (statSync(file).mtimeMs < Date.now() - MAX_TTL)
                    rmSync(file, { force: true });
            }
            catch {
                // Outro processo apagou antes.
            }
        }
    }
    set(key, value, ttlMs) {
        try {
            mkdirSync(this.dir, { recursive: true, mode: 0o700 });
            this.sweep();
            const file = this.path(key);
            const tmp = `${file}.${process.pid}.tmp`;
            writeFileSync(tmp, JSON.stringify({ key, expires: this.now() + ttlMs, value }), {
                mode: 0o600,
            });
            renameSync(tmp, file);
        }
        catch {
            // Cache é otimização: falhar ao gravar não muda a decisão.
        }
    }
}
const RETRY_DELAY_MS = 300;
const USER_AGENT = "vibe-dome (+https://github.com/Cosmess/vibe-dome)";
/**
 * Faz a requisição e devolve status e JSON. 200 e 404 são respostas válidas e vão para o
 * cache; outro status vira MalformedResponseError; falha de rede ou prazo, NetworkError.
 */
export async function requestJson(options, request) {
    const method = request.method ?? "GET";
    const key = `${method} ${request.url} ${request.body === undefined ? "" : JSON.stringify(request.body)}`;
    const cached = options.cache.get(key);
    if (cached)
        return cached;
    let response;
    try {
        response = await attempt(options, request, method);
    }
    catch {
        // Numa árvore de centenas de pacotes, uma falha solta negaria tudo: tenta mais uma vez.
        await new Promise((done) => setTimeout(done, options.retryDelayMs ?? RETRY_DELAY_MS));
        response = await attempt(options, request, method);
    }
    if (response.status === 404) {
        const result = { status: 404, body: null };
        options.cache.set(key, result, request.ttlMs);
        return result;
    }
    if (response.status !== 200) {
        throw new MalformedResponseError(`${method} ${request.url}: status ${response.status}`);
    }
    let body;
    try {
        body = JSON.parse(response.text);
    }
    catch {
        throw new MalformedResponseError(`${method} ${request.url}: corpo não é JSON`);
    }
    const result = { status: 200, body: request.trim ? request.trim(body) : body };
    options.cache.set(key, result, request.ttlMs);
    return result;
}
/** Uma tentativa. Falha de rede, prazo, 429 e 5xx viram NetworkError. */
async function attempt(options, request, method) {
    let status;
    let text;
    try {
        const headers = {
            accept: request.accept ?? "application/json",
            "user-agent": options.userAgent ?? USER_AGENT,
        };
        if (request.body !== undefined)
            headers["content-type"] = "application/json";
        const response = await options.fetch(request.url, {
            method,
            headers,
            redirect: "error",
            signal: AbortSignal.timeout(options.timeoutMs),
            ...(request.body !== undefined ? { body: JSON.stringify(request.body) } : {}),
        });
        status = response.status;
        // O prazo vale também para o corpo.
        text = status === 200 ? await response.text() : "";
    }
    catch (error) {
        throw new NetworkError(`${method} ${request.url}: ${error.message}`);
    }
    if (status >= 500 || status === 429) {
        throw new NetworkError(`${method} ${request.url}: status ${status}`);
    }
    return { status, text };
}
//# sourceMappingURL=http.js.map