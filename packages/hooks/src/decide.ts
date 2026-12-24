// Da leitura do comando ao veredito: junta o que cada instalação traria (pedido, projeto,
// requisitos) e passa ao core. Aqui não há regra sobre pacote; as regras são do core.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  canonicalName,
  check,
  combine,
  defaultScriptsAllowlist,
  type Engine,
  exactVersion,
  type Finding,
  type PackageRequest,
  type Runner,
  resolveNpmTree,
  resolvePythonTree,
  type ScriptsPlan,
  scan,
  scriptsPlan,
  type TreeNode,
  type TreeResolver,
  type TreeSpec,
  treeSpec,
  type Verdict,
} from "@vibe-dome/core";
import { t } from "./language.ts";
import { hasLocalBin, manifestDeps, readJson, readNpmProject } from "./project/npm.ts";
import {
  type PythonDeps,
  readLocalProject,
  readRequirements,
  readScriptDeps,
  readUvProject,
} from "./project/python.ts";
import {
  checkNpmRegistry,
  checkPipIndex,
  checkUvIndex,
  type RegistryContext,
} from "./project/registries.ts";
import { planRebuild, type Rebuild } from "./rebuild.ts";
import {
  type CommandReading,
  Denied,
  type HookDenial,
  type InstallRequest,
  unreadable,
} from "./types.ts";

export interface DecideContext extends RegistryContext {
  engine: Engine;
  runner: Runner;
  /** Pasta do estado do vibe-dome (~/.vibe-dome). */
  stateDir: string;
  /** Resolvedor da árvore trocável nos testes. */
  resolver?: TreeResolver;
}

export interface Decision {
  decision: "allow" | "deny";
  denials: HookDenial[];
  /** Vereditos negados do core, um por instalação. */
  verdicts: { ecosystem: InstallRequest["ecosystem"]; verdict: Verdict }[];
  /** Scripts da allowlist a rodar depois que a instalação terminar (ADR-0013). */
  rebuilds: Rebuild[];
}

/** O que uma instalação traria. */
interface Gathered {
  /** Avaliados com todas as regras. */
  packages: PackageRequest[];
  /** Raízes da árvore a resolver; vazio e sem projeto, não há árvore. */
  specs: TreeSpec[];
  /** Já no lockfile: só malware conhecido importa (ADR-0015). */
  locked: TreeNode[];
  resolver?: TreeResolver;
  /** Arquivos que definem o projeto: se não mudaram desde a última aprovação, vale ela. */
  fingerprint?: string;
}

const VERIFIED_TTL = 24 * 60 * 60 * 1000;

export async function decide(reading: CommandReading, ctx: DecideContext): Promise<Decision> {
  const out: Decision = {
    decision: "allow",
    denials: [...reading.denials],
    verdicts: [],
    rebuilds: [],
  };
  // Uma negação do leitor já decide: nada de rede.
  if (out.denials.length > 0) return { ...out, decision: "deny" };
  for (const install of reading.installs) {
    try {
      const result = await evaluate(install, ctx);
      if (result.verdict.decision === "deny") {
        out.verdicts.push({ ecosystem: install.ecosystem, verdict: result.verdict });
      } else {
        const rebuild = await planRebuild(install, result.scripts, ctx);
        if (rebuild) out.rebuilds.push(rebuild);
      }
    } catch (error) {
      if (!(error instanceof Denied)) throw error;
      out.denials.push(error.denial);
    }
  }
  if (out.denials.length + out.verdicts.length > 0) out.decision = "deny";
  return out;
}

async function evaluate(
  install: InstallRequest,
  ctx: DecideContext,
): Promise<{ verdict: Verdict; scripts: ScriptsPlan }> {
  if (install.scriptsEnabled) {
    throw new Denied(
      "INSTALL_SCRIPT",
      "protection",
      t("liga scripts de instalação", "turns install scripts on"),
    );
  }
  const readsDisk =
    install.project ||
    install.requirements.length + install.constraints.length + install.localProjects.length > 0;
  if (readsDisk && install.after.changes !== undefined) {
    throw unreadable("changes_first", install.after.changes);
  }
  requireDir(install);
  const gathered =
    install.ecosystem === "npm" ? gatherNpm(install, ctx) : gatherPython(install, ctx);
  const { packages, locked, resolver, fingerprint } = gathered;
  // O que já está no lockfile também roda script quando é baixado de novo (`npm ci`).
  const lockedScripts = scriptsPlan(locked, defaultScriptsAllowlist());
  const approved = (scripts: ScriptsPlan) => ({
    verdict: { decision: "allow" as const, findings: [], offline: false },
    scripts: merge(lockedScripts, scripts),
  });
  if (packages.length === 0 && locked.length === 0 && !resolver) return approved(NO_SCRIPTS);
  const marker = fingerprint && join(ctx.stateDir, "verified", fingerprint);
  const remembered = marker && recall(marker);
  if (remembered) return approved(remembered);

  const { engine } = ctx;
  const result = await check(engine, {
    packages,
    ...(resolver ? { resolver: ctx.resolver ?? resolver } : {}),
    allowFreshDependencies: install.manager === "uv",
  });
  const known = await scan(engine, locked);
  // Lockfile adulterado: o nome é conhecido, mas o arquivo vem de outro lugar.
  const outside = known.unverified.map(
    (u): Finding => ({
      code: "UNTRUSTED_SOURCE",
      package: u.package,
      version: u.version,
      path: [u.package],
      evidence: { source: u.source },
    }),
  );
  const findings = [...known.findings, ...outside];
  const verdict: Verdict = {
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

const NO_SCRIPTS: ScriptsPlan = { run: [], skipped: [] };
const merge = (a: ScriptsPlan, b: ScriptsPlan): ScriptsPlan => ({
  run: [...new Set([...a.run, ...b.run])],
  skipped: [...new Set([...a.skipped, ...b.skipped])],
});

/** Projeto aprovado há pouco: o plano de scripts dele. */
function recall(marker: string): ScriptsPlan | undefined {
  try {
    if (Date.now() - statSync(marker).mtimeMs >= VERIFIED_TTL) return undefined;
    const plan = JSON.parse(readFileSync(marker, "utf8")) as ScriptsPlan;
    return Array.isArray(plan.run) && Array.isArray(plan.skipped) ? plan : undefined;
  } catch {
    return undefined;
  }
}

function remember(marker: string, scripts: ScriptsPlan): void {
  try {
    mkdirSync(join(marker, ".."), { recursive: true, mode: 0o700 });
    writeFileSync(marker, JSON.stringify(scripts), { mode: 0o600 });
  } catch {
    // Sem a marca, a próxima instalação só verifica de novo.
  }
}

const cutoff = (ctx: DecideContext): Date =>
  new Date(ctx.engine.now().getTime() - ctx.engine.limits.freshVersionMinAgeDays * 86_400_000);

const fingerprintOf = (kind: string, parts: unknown): string =>
  createHash("sha256").update(kind).update(JSON.stringify(parts)).digest("hex");

/** O primeiro pedido de cada nome: o do comando vem antes do que está no projeto. */
function uniqueByName(packages: readonly PackageRequest[]): PackageRequest[] {
  const seen = new Map<string, PackageRequest>();
  for (const p of packages) {
    const key = canonicalName(p.ecosystem, p.name);
    if (!seen.has(key)) seen.set(key, p);
  }
  return [...seen.values()];
}

const fromRegistry = (p: PackageRequest): boolean => p.source === "registry";

/** `cd pasta-errada; npm install`: o cd falha e a instalação roda onde já estava. */
function requireDir({ cwd, packages, implicit, project, after }: InstallRequest): void {
  if (!project || implicit || packages.length > 0 || cwd === null || existsSync(cwd)) return;
  throw after.creates === undefined
    ? unreadable("unknown_cwd", cwd)
    : unreadable("changes_first", after.creates);
}

/** Projeto que ainda não existe quando o hook roda: `git clone x && cd x && npm install`. */
function requireProject(install: InstallRequest): void {
  const { creates } = install.after;
  if (creates !== undefined && !install.implicit) throw unreadable("changes_first", creates);
}

function gatherNpm(install: InstallRequest, ctx: DecideContext): Gathered {
  let packages = install.packages;
  if (install.action === "exec") {
    packages = packages.filter(
      (p) => p.range !== undefined || !fromRegistry(p) || !hasLocalBin(install.cwd, p.name),
    );
  }
  const project = install.project && install.cwd !== null ? readNpmProject(install.cwd) : undefined;
  if (install.project && !project) requireProject(install);

  const local = install.localProjects.flatMap((dir) =>
    manifestDeps(readJson(join(resolve(install.cwd ?? "", dir), "package.json")) ?? {}, false),
  );
  const pending = (project?.declared ?? []).filter((p) => !project?.lockedNames.has(p.name));
  const asked = uniqueByName([...packages, ...local, ...pending]);
  const scopes = new Set(
    [...asked, ...(project?.declared ?? []), ...(project?.locked ?? [])]
      .filter((p) => p.name.startsWith("@"))
      .map((p) => p.name.split("/")[0]?.toLowerCase() ?? ""),
  );
  checkNpmRegistry(project?.dir ?? install.cwd, scopes, ctx);

  const specs = asked.filter(fromRegistry).map(treeSpec);
  const gathered: Gathered = { packages: asked, specs, locked: project?.locked ?? [] };
  if (specs.length > 0 || project) {
    gathered.resolver = () =>
      resolveNpmTree({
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

function gatherPython(install: InstallRequest, ctx: DecideContext): Gathered {
  const { cwd } = install;
  const deps: PythonDeps = { packages: [...install.packages], constraints: [] };
  const at = (path: string) => resolve(cwd ?? "", path.replace(/^~(?=[/\\]|$)/, ctx.home));
  for (const file of install.requirements) readRequirements(at(file), deps);
  for (const file of install.constraints) readRequirements(at(file), deps, "constraints");
  for (const dir of install.localProjects) readLocalProject(cwd ?? "", dir, deps);
  for (const file of install.scriptFiles) {
    // Script escrito ou baixado no mesmo comando ainda não está no disco.
    const { changes, creates } = install.after;
    const missing = !existsSync(at(file)) && creates !== undefined;
    if (missing || /\.pyw?$/.test(changes ?? "")) throw unreadable("changes_first", file);
    deps.packages.push(...(readScriptDeps(at(file)) ?? []));
  }

  const isUv = install.manager === "uv";
  const project = install.project && cwd !== null ? readUvProject(cwd) : undefined;
  if (install.project && !project) requireProject(install);
  if (isUv) checkUvIndex(project?.dir ?? cwd, ctx);
  else checkPipIndex(cwd, ctx);

  const locked = new Map(
    (project?.locked ?? []).map((n) => [canonicalName("pypi", n.name), n.version]),
  );
  const pending = (project?.declared ?? []).filter((p) => {
    const version = locked.get(canonicalName("pypi", p.name));
    const exact = exactVersion("pypi", p.range);
    return (
      install.upgrade ||
      version === undefined ||
      p.source !== "registry" ||
      (exact && exact !== version)
    );
  });
  // Pasta do próprio projeto não é pacote; git e URL seguem e o core nega.
  const isOwn = (p: PackageRequest) => project?.own.has(canonicalName("pypi", p.name));
  const asked = uniqueByName([...deps.packages, ...pending]).filter(
    (p) => p.source !== "file" || !isOwn(p),
  );
  const packages = [...asked, ...deps.constraints.filter((p) => p.range !== undefined)];
  const roots = asked.length > 0 ? uniqueByName([...asked, ...(project?.declared ?? [])]) : [];
  const specs = roots.filter(fromRegistry).map(treeSpec);
  const gathered: Gathered = { packages, specs, locked: project?.locked ?? [] };
  if (specs.length > 0) {
    gathered.resolver = () =>
      resolvePythonTree({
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
