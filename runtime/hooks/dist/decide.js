// Da leitura do comando ao veredito: junta o que cada instalação traria (pedido, projeto,
// requisitos) e passa ao core. Aqui não há regra sobre pacote; as regras são do core.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { canonicalName, check, combine, defaultScriptsAllowlist, exactVersion, resolveNpmTree, resolvePythonTree, scan, scriptsPlan, treeSpec, } from "../../core/dist/index.js";
import { t } from "./language.js";
import { hasLocalBin, manifestDeps, readJson, readNpmProject } from "./project/npm.js";
import { readLocalProject, readRequirements, readScriptDeps, readUvProject, } from "./project/python.js";
import { checkNpmRegistry, checkPipIndex, checkUvIndex, } from "./project/registries.js";
import { planRebuild } from "./rebuild.js";
import { Denied, unreadable, } from "./types.js";
const VERIFIED_TTL = 24 * 60 * 60 * 1000;
export async function decide(reading, ctx) {
    const out = {
        decision: "allow",
        denials: [...reading.denials],
        verdicts: [],
        rebuilds: [],
    };
    // Uma negação do leitor já decide: nada de rede.
    if (out.denials.length > 0)
        return { ...out, decision: "deny" };
    for (const install of reading.installs) {
        try {
            const result = await evaluate(install, ctx);
            if (result.verdict.decision === "deny") {
                out.verdicts.push({ ecosystem: install.ecosystem, verdict: result.verdict });
            }
            else {
                const rebuild = await planRebuild(install, result.scripts, ctx);
                if (rebuild)
                    out.rebuilds.push(rebuild);
            }
        }
        catch (error) {
            if (!(error instanceof Denied))
                throw error;
            out.denials.push(error.denial);
        }
    }
    if (out.denials.length + out.verdicts.length > 0)
        out.decision = "deny";
    return out;
}
async function evaluate(install, ctx) {
    if (install.scriptsEnabled) {
        throw new Denied("INSTALL_SCRIPT", "protection", t("liga scripts de instalação", "turns install scripts on"));
    }
    const readsDisk = install.project ||
        install.requirements.length + install.constraints.length + install.localProjects.length > 0;
    if (readsDisk && install.after.changes !== undefined) {
        throw unreadable("changes_first", install.after.changes);
    }
    requireDir(install);
    const gathered = install.ecosystem === "npm" ? gatherNpm(install, ctx) : gatherPython(install, ctx);
    const { packages, locked, resolver, fingerprint } = gathered;
    // O que já está no lockfile também roda script quando é baixado de novo (`npm ci`).
    const lockedScripts = scriptsPlan(locked, defaultScriptsAllowlist());
    const approved = (scripts) => ({
        verdict: { decision: "allow", findings: [], offline: false },
        scripts: merge(lockedScripts, scripts),
    });
    if (packages.length === 0 && locked.length === 0 && !resolver)
        return approved(NO_SCRIPTS);
    const marker = fingerprint && join(ctx.stateDir, "verified", fingerprint);
    const remembered = marker && recall(marker);
    if (remembered)
        return approved(remembered);
    const { engine } = ctx;
    const result = await check(engine, {
        packages,
        ...(resolver ? { resolver: ctx.resolver ?? resolver } : {}),
        allowFreshDependencies: install.manager === "uv",
    });
    const known = await scan(engine, locked);
    // Lockfile adulterado: o nome é conhecido, mas o arquivo vem de outro lugar.
    const outside = known.unverified.map((u) => ({
        code: "UNTRUSTED_SOURCE",
        package: u.package,
        version: u.version,
        path: [u.package],
        evidence: { source: u.source },
    }));
    const findings = [...known.findings, ...outside];
    const verdict = {
        decision: findings.length > 0 ? "deny" : "allow",
        findings,
        offline: known.offline,
    };
    const combined = combine([result, verdict]);
    if (marker && combined.decision === "allow" && !combined.offline) {
        remember(marker, result.scripts);
    }
    return { verdict: combined, scripts: merge(lockedScripts, result.scripts) };
}
const NO_SCRIPTS = { run: [], skipped: [] };
const merge = (a, b) => ({
    run: [...new Set([...a.run, ...b.run])],
    skipped: [...new Set([...a.skipped, ...b.skipped])],
});
/** Projeto aprovado há pouco: o plano de scripts dele. */
function recall(marker) {
    try {
        if (Date.now() - statSync(marker).mtimeMs >= VERIFIED_TTL)
            return undefined;
        const plan = JSON.parse(readFileSync(marker, "utf8"));
        return Array.isArray(plan.run) && Array.isArray(plan.skipped) ? plan : undefined;
    }
    catch {
        return undefined;
    }
}
function remember(marker, scripts) {
    try {
        mkdirSync(join(marker, ".."), { recursive: true, mode: 0o700 });
        writeFileSync(marker, JSON.stringify(scripts), { mode: 0o600 });
    }
    catch {
        // Sem a marca, a próxima instalação só verifica de novo.
    }
}
const cutoff = (ctx) => new Date(ctx.engine.now().getTime() - ctx.engine.limits.freshVersionMinAgeDays * 86_400_000);
const fingerprintOf = (kind, parts) => createHash("sha256").update(kind).update(JSON.stringify(parts)).digest("hex");
/** O primeiro pedido de cada nome: o do comando vem antes do que está no projeto. */
function uniqueByName(packages) {
    const seen = new Map();
    for (const p of packages) {
        const key = canonicalName(p.ecosystem, p.name);
        if (!seen.has(key))
            seen.set(key, p);
    }
    return [...seen.values()];
}
const fromRegistry = (p) => p.source === "registry";
/** `cd pasta-errada; npm install`: o cd falha e a instalação roda onde já estava. */
function requireDir({ cwd, packages, implicit, project, after }) {
    if (!project || implicit || packages.length > 0 || cwd === null || existsSync(cwd))
        return;
    throw after.creates === undefined
        ? unreadable("unknown_cwd", cwd)
        : unreadable("changes_first", after.creates);
}
/** Projeto que ainda não existe quando o hook roda: `git clone x && cd x && npm install`. */
function requireProject(install) {
    const { creates } = install.after;
    if (creates !== undefined && !install.implicit)
        throw unreadable("changes_first", creates);
}
function gatherNpm(install, ctx) {
    let packages = install.packages;
    if (install.action === "exec") {
        packages = packages.filter((p) => p.range !== undefined || !fromRegistry(p) || !hasLocalBin(install.cwd, p.name));
    }
    const project = install.project && install.cwd !== null ? readNpmProject(install.cwd) : undefined;
    if (install.project && !project)
        requireProject(install);
    const local = install.localProjects.flatMap((dir) => manifestDeps(readJson(join(resolve(install.cwd ?? "", dir), "package.json")) ?? {}, false));
    const pending = (project?.declared ?? []).filter((p) => !project?.lockedNames.has(p.name));
    const asked = uniqueByName([...packages, ...local, ...pending]);
    const scopes = new Set([...asked, ...(project?.declared ?? []), ...(project?.locked ?? [])]
        .filter((p) => p.name.startsWith("@"))
        .map((p) => p.name.split("/")[0]?.toLowerCase() ?? ""));
    checkNpmRegistry(project?.dir ?? install.cwd, scopes, ctx);
    const specs = asked.filter(fromRegistry).map(treeSpec);
    const gathered = { packages: asked, specs, locked: project?.locked ?? [] };
    if (specs.length > 0 || project) {
        gathered.resolver = () => resolveNpmTree({
            specs,
            ...(project ? { projectDir: project.dir } : {}),
            before: cutoff(ctx),
            runner: ctx.runner,
            timeoutMs: ctx.engine.limits.treeTimeoutMs,
            upgrade: install.upgrade,
        });
    }
    if (project && packages.length + local.length === 0 && !install.upgrade) {
        gathered.fingerprint = fingerprintOf("npm", [
            project.dir,
            project.declared,
            project.locked.map((n) => [n.name, n.version, n.source]),
        ]);
    }
    return gathered;
}
function gatherPython(install, ctx) {
    const { cwd } = install;
    const deps = { packages: [...install.packages], constraints: [] };
    const at = (path) => resolve(cwd ?? "", path.replace(/^~(?=[/\\]|$)/, ctx.home));
    for (const file of install.requirements)
        readRequirements(at(file), deps);
    for (const file of install.constraints)
        readRequirements(at(file), deps, "constraints");
    for (const dir of install.localProjects)
        readLocalProject(cwd ?? "", dir, deps);
    for (const file of install.scriptFiles) {
        // Script escrito ou baixado no mesmo comando ainda não está no disco.
        const { changes, creates } = install.after;
        const missing = !existsSync(at(file)) && creates !== undefined;
        if (missing || /\.pyw?$/.test(changes ?? ""))
            throw unreadable("changes_first", file);
        deps.packages.push(...(readScriptDeps(at(file)) ?? []));
    }
    const isUv = install.manager === "uv";
    const project = install.project && cwd !== null ? readUvProject(cwd) : undefined;
    if (install.project && !project)
        requireProject(install);
    if (isUv)
        checkUvIndex(project?.dir ?? cwd, ctx);
    else
        checkPipIndex(cwd, ctx);
    const locked = new Map((project?.locked ?? []).map((n) => [canonicalName("pypi", n.name), n.version]));
    const pending = (project?.declared ?? []).filter((p) => {
        const version = locked.get(canonicalName("pypi", p.name));
        const exact = exactVersion("pypi", p.range);
        return (install.upgrade ||
            version === undefined ||
            p.source !== "registry" ||
            (exact && exact !== version));
    });
    // Pasta do próprio projeto não é pacote; git e URL seguem e o core nega.
    const isOwn = (p) => project?.own.has(canonicalName("pypi", p.name));
    const asked = uniqueByName([...deps.packages, ...pending]).filter((p) => p.source !== "file" || !isOwn(p));
    const packages = [...asked, ...deps.constraints.filter((p) => p.range !== undefined)];
    const roots = asked.length > 0 ? uniqueByName([...asked, ...(project?.declared ?? [])]) : [];
    const specs = roots.filter(fromRegistry).map(treeSpec);
    const gathered = { packages, specs, locked: project?.locked ?? [] };
    if (specs.length > 0) {
        gathered.resolver = () => resolvePythonTree({
            specs,
            tool: isUv ? "uv" : "pip",
            ...(project ? { projectDir: project.dir } : {}),
            // No uv o corte iria parar no uv.lock da pessoa (ADR-0020).
            ...(isUv ? {} : { before: cutoff(ctx) }),
            runner: ctx.runner,
            timeoutMs: ctx.engine.limits.treeTimeoutMs,
        });
    }
    if (project && deps.packages.length === 0 && !install.upgrade) {
        gathered.fingerprint = fingerprintOf("uv", [
            project.dir,
            project.declared,
            project.locked.map((n) => [n.name, n.version, n.source]),
        ]);
    }
    return gathered;
}
//# sourceMappingURL=decide.js.map