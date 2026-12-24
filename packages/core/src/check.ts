// `check`: decide um pedido de instalação inteiro. Primeiro os pacotes pedidos; se
// todos passam, a árvore que o gerenciador instalaria, só nos nós novos ou alterados
// (SPEC, "Análise incremental"). Sem rede, só os pacotes pedidos (ADR-0012).

import { mapLimit } from "./clients/osv.ts";
import type { Engine } from "./engine.ts";
import { ResolutionError } from "./process.ts";
import { defaultScriptsAllowlist, type ScriptsPlan, scriptsPlan } from "./scripts.ts";
import type { ResolvedTree } from "./tree/npm.ts";
import { newNodes, type TreeNode, type TreeSpec } from "./tree/types.ts";
import type { Finding, PackageRequest, Verdict } from "./types.ts";

export type TreeResolver = (specs: TreeSpec[]) => Promise<ResolvedTree>;

export interface CheckOptions {
  /** Pacotes pedidos, todos do mesmo ecossistema. */
  packages: PackageRequest[];
  /** Resolve a árvore; ausente, só os pacotes pedidos são avaliados. */
  resolver?: TreeResolver;
  /** O comando religa scripts de instalação. */
  scriptsEnabled?: boolean;
  scriptsAllowlist?: ReadonlySet<string>;
  /** Dependência indireta recente não nega (uv, sem corte de data: ADR-0020). */
  allowFreshDependencies?: boolean;
}

export interface CheckResult extends Verdict {
  /** Quantos pacotes foram avaliados (pedidos e nós novos da árvore). */
  checked: number;
  /** Scripts de instalação: quais o vibe-dome roda e quais ficam desligados. */
  scripts: ScriptsPlan;
}

const CONCURRENCY = 8;

export async function check(engine: Engine, options: CheckOptions): Promise<CheckResult> {
  const scriptsEnabled = options.scriptsEnabled ?? false;
  const top = await Promise.all(
    options.packages.map((request) => engine.evaluate(request, { scriptsEnabled })),
  );
  const empty: ScriptsPlan = { run: [], skipped: [] };
  const stop =
    top.some((v) => v.decision === "deny") ||
    engine.offline ||
    top.some((v) => v.offline) ||
    !options.resolver;
  if (stop || !options.resolver) return { ...combine(top), checked: top.length, scripts: empty };

  const specs = options.packages.map(treeSpec);
  let tree: ResolvedTree;
  try {
    tree = await withTimeout(options.resolver(specs), engine.limits.treeTimeoutMs);
  } catch (error) {
    const reason = error instanceof ResolutionError ? "resolution" : "error";
    const finding: Finding = {
      code: "UNVERIFIABLE",
      package: options.packages[0]?.name ?? "",
      path: options.packages.slice(0, 1).map((p) => p.name),
      evidence: { reason, detail: (error as Error).message.slice(0, 300) },
    };
    const failed: Verdict = { decision: "deny", findings: [finding], offline: false };
    return { ...combine([...top, failed]), checked: top.length, scripts: empty };
  }
  const result = await checkTree(engine, tree, {
    scriptsEnabled,
    allowFreshDependencies: options.allowFreshDependencies ?? false,
    ...(options.scriptsAllowlist ? { scriptsAllowlist: options.scriptsAllowlist } : {}),
  });
  return {
    ...combine([...top, result]),
    checked: top.length + result.checked,
    scripts: result.scripts,
  };
}

export function treeSpec(p: PackageRequest): TreeSpec {
  return {
    name: p.name,
    ...(p.range === undefined ? {} : { range: p.range }),
    ...(p.extras === undefined ? {} : { extras: p.extras }),
  };
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ResolutionError(`resolution timed out after ${ms} ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Avalia os nós novos de uma árvore já resolvida. */
export async function checkTree(
  engine: Engine,
  tree: ResolvedTree,
  options: Pick<
    CheckOptions,
    "scriptsEnabled" | "scriptsAllowlist" | "allowFreshDependencies"
  > = {},
): Promise<CheckResult> {
  const nodes = newNodes(tree.nodes, tree.previous);
  const registry = nodes.filter((n) => n.source === "registry");
  const verdicts: Verdict[] = nodes
    .filter((n) => n.source !== "registry" && n.source !== "file")
    .map((n) => ({ decision: "deny", findings: [untrusted(n)], offline: false }));

  try {
    await engine.prefetchOsv(
      registry.map((n) => ({ ecosystem: n.ecosystem, name: n.name, version: n.version })),
    );
  } catch {
    // Sem o lote, cada avaliação consulta o OSV sozinha e falha fechada se preciso.
  }
  const results: Verdict[] = new Array(registry.length);
  await mapLimit(registry, CONCURRENCY, async (node, index) => {
    const verdict = await engine.evaluate(
      { ecosystem: node.ecosystem, name: node.name, range: exactRange(node), source: "registry" },
      { path: node.path, scriptsEnabled: options.scriptsEnabled ?? false },
    );
    results[index] =
      options.allowFreshDependencies && node.path.length > 1 ? withoutFresh(verdict) : verdict;
  });
  verdicts.push(...results);
  const plan = scriptsPlan(nodes, options.scriptsAllowlist ?? defaultScriptsAllowlist());
  return { ...combine(verdicts), checked: nodes.length, scripts: plan };
}

function withoutFresh(verdict: Verdict): Verdict {
  const findings = verdict.findings.filter((f) => f.code !== "FRESH_VERSION");
  if (findings.length === verdict.findings.length) return verdict;
  if (findings.length > 0) return { ...verdict, findings };
  return { decision: "allow", findings, offline: verdict.offline };
}

/** Versão exata na sintaxe do ecossistema: `1.2.3` no npm, `==1.2.3` no PyPI. */
export function exactRange(node: Pick<TreeNode, "ecosystem" | "version">): string {
  return node.ecosystem === "pypi" ? `==${node.version}` : node.version;
}

function untrusted(node: TreeNode): Finding {
  return {
    code: "UNTRUSTED_SOURCE",
    package: node.name,
    version: node.version,
    path: node.path,
    evidence: { source: node.source },
  };
}

/** Junta vereditos: nega se algum nega; achados sem repetição; a primeira sugestão. */
export function combine(verdicts: Verdict[]): Verdict {
  const seen = new Set<string>();
  const findings: Finding[] = [];
  for (const verdict of verdicts) {
    for (const finding of verdict.findings) {
      const key = `${finding.code} ${finding.package} ${finding.version ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push(finding);
    }
  }
  const combined: Verdict = {
    decision: findings.length > 0 ? "deny" : "allow",
    findings,
    offline: verdicts.some((v) => v.offline),
  };
  const suggestion = verdicts.find((v) => v.suggestion)?.suggestion;
  if (suggestion) combined.suggestion = suggestion;
  return combined;
}

export { ResolutionError };
