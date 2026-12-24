// Árvore Python sem executar código de pacote (SPEC, "Árvore Python"): só wheels.
//
// - pip: `pip install --dry-run --report --only-binary :all:` no ambiente do usuário,
//   com `--ignore-installed` para o relatório vir completo. O corte de data usa
//   `--uploaded-prior-to` quando o pip instalado tem a opção (conferido no pip 26.2).
// - uv: `uv pip compile --only-binary :all: --exclude-newer` (conferido no uv 0.14).
//
// Os pedidos vão para um arquivo de requisitos temporário, nunca para a linha de comando.
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonicalName } from "../names.js";
import { errorTail, ResolutionError } from "../process.js";
import { nodeKey } from "./types.js";
export const PYPI_INDEX = "https://pypi.org/simple";
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const PY_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
/** Especificador PEP 440; sem quebra de linha, `;`, `@` ou `-` no começo (opções do pip). */
const PY_RANGE = /^[\s0-9A-Za-z.*+!=<>~,]*$/;
export function validPythonSpec(spec) {
    return (PY_NAME.test(spec.name) &&
        (spec.range === undefined || PY_RANGE.test(spec.range)) &&
        (spec.extras ?? []).every((e) => PY_NAME.test(e)));
}
function requirementsFor(specs) {
    const line = (s) => `${s.name}${s.extras?.length ? `[${s.extras.join(",")}]` : ""}${s.range ?? ""}`;
    return `${specs.map(line).join("\n")}\n`;
}
/** Nome do requisito numa linha de Requires-Dist (`idna<4,>=2.5`, `h2<5; extra == "h2"`). */
function requirementName(line) {
    const m = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(line);
    return m?.[1] ? canonicalName("pypi", m[1]) : null;
}
/** Caminhos mais curtos a partir das raízes, por um grafo pai → filhos. */
function shortestPaths(roots, children, display) {
    const paths = new Map();
    const queue = [];
    for (const root of roots) {
        if (paths.has(root))
            continue;
        paths.set(root, [display.get(root) ?? root]);
        queue.push(root);
    }
    while (queue.length > 0) {
        const parent = queue.shift();
        for (const child of children.get(parent) ?? []) {
            if (paths.has(child))
                continue;
            paths.set(child, [...(paths.get(parent) ?? []), display.get(child) ?? child]);
            queue.push(child);
        }
    }
    return paths;
}
function sourceOfDownload(info) {
    if (isObj(info.vcs_info))
        return "git";
    if (isObj(info.dir_info))
        return "file";
    const url = typeof info.url === "string" ? info.url : "";
    if (url.startsWith("file:"))
        return "file";
    if (url.startsWith("https://files.pythonhosted.org/") || url.startsWith("https://pypi.org/")) {
        return "registry";
    }
    return "url";
}
/** Lê o relatório de instalação do pip (formato 1). */
export function parsePipReport(report) {
    if (!isObj(report) || !Array.isArray(report.install)) {
        throw new ResolutionError("pip report without `install`");
    }
    const items = [];
    for (const item of report.install) {
        if (!isObj(item) || !isObj(item.metadata))
            continue;
        const { name, version } = item.metadata;
        if (typeof name !== "string" || typeof version !== "string")
            continue;
        const requires = Array.isArray(item.metadata.requires_dist)
            ? item.metadata.requires_dist.filter((r) => typeof r === "string")
            : [];
        items.push({
            key: canonicalName("pypi", name),
            name,
            version,
            requested: item.requested === true,
            info: isObj(item.download_info) ? item.download_info : {},
            requires,
        });
    }
    const keys = new Set(items.map((i) => i.key));
    const children = new Map();
    for (const item of items) {
        const deps = new Set();
        for (const line of item.requires) {
            const dep = requirementName(line);
            if (dep && keys.has(dep) && dep !== item.key)
                deps.add(dep);
        }
        children.set(item.key, deps);
    }
    const display = new Map(items.map((i) => [i.key, i.name]));
    const paths = shortestPaths(items.filter((i) => i.requested).map((i) => i.key), children, display);
    return items.map((item) => ({
        ecosystem: "pypi",
        name: item.name,
        version: item.version,
        source: sourceOfDownload(item.info),
        path: paths.get(item.key) ?? [item.name],
        hasInstallScript: false,
    }));
}
/** Lê a saída do `uv pip compile` (anotações `# via` em linha ou em bloco). */
export function parseUvCompile(text) {
    const entries = [];
    let current = null;
    let inVia = false;
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trimEnd();
        const pin = /^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?==([^\s;#]+)(?:\s*#\s*via\s+(.*))?/.exec(line);
        if (pin?.[1] && pin[2]) {
            current = { key: canonicalName("pypi", pin[1]), name: pin[1], version: pin[2], via: [] };
            entries.push(current);
            inVia = false;
            if (pin[3])
                current.via.push(...pin[3].split(",").map((s) => s.trim()));
            continue;
        }
        if (!current)
            continue;
        const via = /^\s+#\s*via(?:\s+(.*))?$/.exec(line);
        if (via) {
            inVia = via[1] === undefined;
            if (via[1])
                current.via.push(via[1].trim());
            continue;
        }
        const more = /^\s+#\s+(\S.*)$/.exec(line);
        if (inVia && more?.[1])
            current.via.push(more[1].trim());
    }
    const keys = new Set(entries.map((e) => e.key));
    const children = new Map();
    const roots = [];
    for (const entry of entries) {
        const parents = entry.via.map((v) => canonicalName("pypi", v.split(/\s/)[0] ?? v));
        const known = parents.filter((p) => keys.has(p));
        if (known.length === 0)
            roots.push(entry.key);
        for (const parent of known) {
            const set = children.get(parent) ?? new Set();
            set.add(entry.key);
            children.set(parent, set);
        }
    }
    const paths = shortestPaths(roots, children, new Map(entries.map((e) => [e.key, e.name])));
    return entries.map((entry) => ({
        ecosystem: "pypi",
        name: entry.name,
        version: entry.version,
        source: "registry",
        path: paths.get(entry.key) ?? [entry.name],
        hasInstallScript: false,
    }));
}
/** Chaves `nome@versão` do uv.lock, para a análise incremental com uv. */
export function uvLockKeys(text) {
    const keys = new Set();
    for (const block of text.split(/^\[\[package\]\]\s*$/m).slice(1)) {
        const name = /^name\s*=\s*"([^"]+)"/m.exec(block)?.[1];
        const version = /^version\s*=\s*"([^"]+)"/m.exec(block)?.[1];
        if (name && version)
            keys.add(nodeKey({ name: canonicalName("pypi", name), version }));
    }
    return keys;
}
const priorToSupport = new Map();
async function pipHasUploadedPriorTo(pip, runner, cwd) {
    const key = pip.join(" ");
    const known = priorToSupport.get(key);
    if (known !== undefined)
        return known;
    const [command, ...prefix] = pip;
    const help = await runner(command, [...prefix, "install", "--help"], { cwd, timeoutMs: 15_000 });
    const supported = help.code === 0 && help.stdout.includes("--uploaded-prior-to");
    priorToSupport.set(key, supported);
    return supported;
}
export async function resolvePythonTree(options) {
    for (const spec of options.specs) {
        if (!validPythonSpec(spec))
            throw new ResolutionError(`invalid request: ${spec.name}`);
    }
    const dir = await mkdtemp(join(tmpdir(), "vibe-dome-py-"));
    try {
        const requirements = join(dir, "requirements.in");
        await writeFile(requirements, requirementsFor(options.specs));
        const before = options.before?.toISOString().replace(/\.\d{3}Z$/, "Z");
        if (options.tool === "uv") {
            let previous = new Set();
            const lockPath = options.projectDir ? join(options.projectDir, "uv.lock") : null;
            if (lockPath && existsSync(lockPath))
                previous = uvLockKeys(await readFile(lockPath, "utf8"));
            const result = await options.runner("uv", [
                "pip",
                "compile",
                requirements,
                "--only-binary",
                ":all:",
                ...(before ? ["--exclude-newer", before] : []),
                "--default-index",
                PYPI_INDEX,
                "--no-config",
                "--no-header",
                "--quiet",
            ], { cwd: dir, timeoutMs: options.timeoutMs });
            if (result.code !== 0)
                throw new ResolutionError(`uv: ${errorTail(result)}`);
            const nodes = parseUvCompile(result.stdout).map((n) => ({
                ...n,
                name: canonicalName("pypi", n.name),
            }));
            return { nodes, previous };
        }
        const pip = options.pip ?? [process.platform === "win32" ? "python" : "python3", "-m", "pip"];
        const [command, ...prefix] = pip;
        const report = join(dir, "report.json");
        const args = [
            ...prefix,
            "--isolated",
            "--disable-pip-version-check",
            "--no-input",
            "install",
            "--dry-run",
            // Sem isto o pip omite o que já está no Python dele, que pode não ser o do projeto.
            "--ignore-installed",
            "--quiet",
            "--report",
            report,
            "--only-binary",
            ":all:",
            "--index-url",
            PYPI_INDEX,
            "-r",
            requirements,
        ];
        if (before && (await pipHasUploadedPriorTo(pip, options.runner, dir))) {
            args.push("--uploaded-prior-to", before);
        }
        const result = await options.runner(command, args, { cwd: dir, timeoutMs: options.timeoutMs });
        if (result.code !== 0)
            throw new ResolutionError(`pip: ${errorTail(result)}`);
        let parsed;
        try {
            parsed = JSON.parse(await readFile(report, "utf8"));
        }
        catch (error) {
            throw new ResolutionError(`pip report: ${error.message}`);
        }
        // Sem lockfile não há o que comparar: tudo no relatório é avaliado.
        return { nodes: parsePipReport(parsed), previous: new Set() };
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
}
//# sourceMappingURL=python.js.map