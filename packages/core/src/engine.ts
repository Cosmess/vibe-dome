// Motor de decisão: monta o contexto de um PackageRequest e aplica as regras.
//
// Ordem: origem; checagens rápidas na base local; sem rede, ADR-0012; com rede,
// metadados do registry e OSV. Falha fechada: rede fora cai no modo offline, resposta
// estranha, faixa incompreensível ou prazo estourado viram UNVERIFIABLE.

import { defaultLocalBase, isMaliciousVersion, type LocalBase } from "./base/local-base.ts";
import { NpmClient } from "./clients/npm.ts";
import { OsvClient, type OsvQuery } from "./clients/osv.ts";
import { PypiClient } from "./clients/pypi.ts";
import {
  type Cache,
  type FetchLike,
  type HttpOptions,
  MalformedResponseError,
  MemoryCache,
  NetworkError,
} from "./http.ts";
import { DEFAULT_LIMITS, type Limits } from "./limits.ts";
import { isMalware, type PackageMetadata, type Vulnerability } from "./metadata.ts";
import { canonicalName } from "./names.ts";
import { exactVersion } from "./ranges.ts";
import { resolveVersion } from "./resolve.ts";
import type { Rule, RuleContext } from "./rules/context.ts";
import { DAY } from "./rules/context.ts";
import { freshVersion } from "./rules/fresh-version.ts";
import { importName } from "./rules/import-name.ts";
import { installScript } from "./rules/install-script.ts";
import { knownMalware } from "./rules/known-malware.ts";
import { lookalike } from "./rules/lookalike.ts";
import { newPackage } from "./rules/new-package.ts";
import { notFound } from "./rules/not-found.ts";
import { removedVersion } from "./rules/removed-version.ts";
import { untrustedSource } from "./rules/untrusted-source.ts";
import { suggestionFor } from "./suggest.ts";
import type { Ecosystem, Evidence, Finding, PackageRequest, ReasonCode, Verdict } from "./types.ts";

/** Pacote vazio e nosso, sempre negado: serve para ver o bloqueio acontecer. */
export const CANARY = "@vibe-dome/canary";

/**
 * O que uma exceção libera: suspeitas sobre a identidade do pacote, que uma pessoa pode
 * conferir. Malware, versão recente demais e o que não deu para verificar ficam de fora.
 */
export const RELEASABLE: ReadonlySet<ReasonCode> = new Set([
  "LOOKALIKE",
  "IMPORT_NAME",
  "NEW_PACKAGE",
]);

/** Versões que a pessoa liberou para um pacote (nome na forma canônica). */
export type Exceptions = (ecosystem: Ecosystem, name: string) => readonly string[];

export interface EngineOptions {
  fetch?: FetchLike;
  cache?: Cache;
  base?: LocalBase;
  limits?: Limits;
  now?: () => Date;
  /** Sem rede: decide só com a base local (ADR-0012). */
  offline?: boolean;
  /** Exceções abertas pela pessoa (ADR-0021). */
  exceptions?: Exceptions;
}

export interface EvaluateOptions {
  /** Caminho na árvore até o pacote; padrão: só o próprio nome. */
  path?: string[];
  /** O comando religa scripts de instalação. */
  scriptsEnabled?: boolean;
}

export interface Assessment {
  verdict: Verdict;
  /** Versão avaliada; null quando a decisão saiu antes de conhecê-la. */
  version: string | null;
}

const RULES: Rule[] = [
  notFound,
  knownMalware,
  removedVersion,
  freshVersion,
  newPackage,
  installScript,
];

class Timeout extends Error {}

export class Engine {
  readonly base: LocalBase;
  readonly limits: Limits;
  readonly now: () => Date;
  readonly offline: boolean;
  private readonly exceptions: Exceptions;
  private readonly npm: NpmClient;
  private readonly pypi: PypiClient;
  private readonly osv: OsvClient;
  /** Resultados do OSV buscados em lote, por `ecossistema nome versão`. */
  private readonly prefetched = new Map<string, Vulnerability[]>();

  constructor(options: EngineOptions = {}) {
    this.base = options.base ?? defaultLocalBase();
    this.limits = options.limits ?? DEFAULT_LIMITS;
    this.now = options.now ?? (() => new Date());
    this.offline = options.offline ?? false;
    this.exceptions = options.exceptions ?? (() => []);
    const http: HttpOptions = {
      fetch: options.fetch ?? fetch,
      cache: options.cache ?? new MemoryCache(),
      timeoutMs: this.limits.requestTimeoutMs,
    };
    this.npm = new NpmClient(http);
    this.pypi = new PypiClient(http);
    this.osv = new OsvClient(http);
  }

  /**
   * Busca no OSV, em lote, as consultas que `evaluate` faria para cada pacote: por versão
   * e, para não popular, pelo pacote inteiro. Usado antes de avaliar uma árvore.
   */
  async prefetchOsv(queries: OsvQuery[]): Promise<void> {
    const all: OsvQuery[] = [];
    for (const q of queries) {
      all.push(q);
      const request = { ecosystem: q.ecosystem, name: q.name, source: "registry" as const };
      if (!this.isPopular(request)) all.push({ ecosystem: q.ecosystem, name: q.name });
    }
    const pending = [...new Map(all.map((q) => [osvKey(q), q])).values()].filter(
      (q) => !this.prefetched.has(osvKey(q)),
    );
    const results = await this.osv.queryBatch(pending);
    for (const [i, q] of pending.entries()) this.prefetched.set(osvKey(q), results[i] ?? []);
  }

  /** Consulta em lote sem guardar: para o `scan`. */
  osvBatch(queries: OsvQuery[]): Promise<Vulnerability[][]> {
    return this.osv.queryBatch(queries);
  }

  private async vulns(query: OsvQuery): Promise<Vulnerability[]> {
    return (
      this.prefetched.get(osvKey(query)) ??
      this.osv.query(query.ecosystem, query.name, query.version)
    );
  }

  async evaluate(request: PackageRequest, options: EvaluateOptions = {}): Promise<Verdict> {
    const released = this.exceptions(
      request.ecosystem,
      canonicalName(request.ecosystem, request.name),
    );
    return (await this.judge(request, options, released, released.length > 0)).verdict;
  }

  /** Avaliação completa, sem exceções e com a versão: é o que o `allow` mostra à pessoa. */
  assess(request: PackageRequest): Promise<Assessment> {
    return this.judge(request, {}, [], true);
  }

  /** `complete`: nome de import não encerra a avaliação, para as outras regras rodarem. */
  private async judge(
    request: PackageRequest,
    options: EvaluateOptions,
    released: readonly string[],
    complete: boolean,
  ): Promise<Assessment> {
    const early = (verdict: Verdict): Assessment => ({ verdict, version: null });
    const path = options.path ?? [request.name];
    const withPath = (findings: Finding[]) => findings.map((f) => ({ ...f, path }));

    const untrusted = untrustedSource(request);
    if (untrusted.length > 0) return early(this.verdict(request, withPath(untrusted), false));

    let quick = this.quickChecks(request);
    if (!this.offline && quick.some((f) => f.code === "KNOWN_MALWARE")) {
      // Pacote legítimo que foi sequestrado: a versão decide (ADR-0022).
      if (await this.isEstablished(request)) {
        quick = quick.filter((f) => f.code !== "KNOWN_MALWARE");
      }
    }
    const held = complete && !this.offline && quick.every((f) => f.code === "IMPORT_NAME");
    if (quick.length > 0 && !held) {
      return early(this.verdict(request, withPath(quick), this.offline));
    }
    if (this.offline) return early(this.offlineVerdict(request, path));

    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Timeout()), this.limits.decisionTimeoutMs);
    });
    try {
      const { findings, version } = await Promise.race([
        this.online(request, path, options),
        deadline,
      ]);
      const all = [...withPath(quick), ...findings];
      const kept =
        version !== null && released.includes(version)
          ? all.filter((f) => !RELEASABLE.has(f.code))
          : all;
      return { verdict: this.verdict(request, kept, false), version };
    } catch (error) {
      if (error instanceof NetworkError) {
        return early(
          quick.length > 0
            ? this.verdict(request, withPath(quick), true)
            : this.offlineVerdict(request, path),
        );
      }
      const reason =
        error instanceof Timeout
          ? "timeout"
          : error instanceof MalformedResponseError
            ? "malformed"
            : "error";
      return early(this.verdict(request, [unverifiable(request, path, { reason })], false));
    } finally {
      clearTimeout(timer);
    }
  }

  /** Base local sem rede: pacote de teste, nome de import e pacote inteiro malicioso. */
  private quickChecks(request: PackageRequest): Finding[] {
    const { ecosystem, name } = request;
    if (ecosystem === "npm" && canonicalName(ecosystem, name) === CANARY) {
      return [{ code: "CANARY", package: name, path: [name], evidence: {} }];
    }
    const findings = importName({ ecosystem, name, base: this.base });
    const local = this.base.malicious(ecosystem, name);
    if (local?.whole) {
      findings.push({
        code: "KNOWN_MALWARE",
        package: name,
        path: [name],
        evidence: { ids: "ossf/malicious-packages", source: "base" },
      });
    }
    return findings;
  }

  /** ADR-0012: decide só sobre o pacote pedido, com a base local. */
  private offlineVerdict(request: PackageRequest, path: string[]): Verdict {
    const { ecosystem, name } = request;
    const findings = lookalike({
      ecosystem,
      name,
      weeklyDownloads: null,
      base: this.base,
      limits: this.limits,
    });
    const local = this.base.malicious(ecosystem, name);
    const exact = exactVersion(ecosystem, request.range) ?? undefined;
    if (local && isMaliciousVersion(local, exact)) {
      findings.push({
        code: "KNOWN_MALWARE",
        package: name,
        path,
        evidence: { ids: "ossf/malicious-packages", source: "base" },
        ...(exact ? { version: exact } : {}),
      });
    }
    // Versão exata de popular: sem rede, a idade dela não pode ser conferida.
    if (findings.length === 0 && (!this.isPopular(request) || exact)) {
      findings.push(unverifiable(request, path, { reason: "offline" }));
    }
    return this.verdict(
      request,
      findings.map((f) => ({ ...f, path })),
      true,
    );
  }

  private async online(
    request: PackageRequest,
    path: string[],
    options: EvaluateOptions,
  ): Promise<{ findings: Finding[]; version: string | null }> {
    const { ecosystem, name } = request;
    const now = this.now();
    const metadata = await (ecosystem === "npm"
      ? this.npm.metadata(name)
      : this.pypi.metadata(name));
    const popular = this.isPopular(request);
    const weeklyDownloads = this.downloadsMatter(request, metadata, now)
      ? await this.npm.weeklyDownloads(name)
      : null;

    const resolution = metadata?.exists
      ? resolveVersion(metadata, request.range, now, this.limits)
      : null;
    if (resolution && !resolution.understood) {
      const finding = unverifiable(request, path, { reason: "range", range: request.range ?? "" });
      return { findings: [finding], version: null };
    }
    const requestedExact = resolution?.requestedExact ?? exactVersion(ecosystem, request.range);
    const resolved = resolution?.resolved ?? null;
    const queried = requestedExact ?? resolved;

    const [versionVulns, packageVulns] = await Promise.all([
      queried ? this.vulns({ ecosystem, name, version: queried }) : Promise.resolve([]),
      popular ? Promise.resolve([]) : this.vulns({ ecosystem, name }),
    ]);

    const context: RuleContext = {
      request,
      path,
      metadata,
      resolved,
      requestedExact,
      mature: resolution?.mature ?? null,
      escapesCutoff: resolution?.escapesCutoff ?? false,
      weeklyDownloads,
      versionVulns,
      packageVulns,
      popular,
      established: isEstablished(metadata, now, this.limits),
      scriptsEnabled: options.scriptsEnabled ?? false,
      fixesKnownVulnerability: false,
      base: this.base,
      limits: this.limits,
      now,
    };
    if (freshVersion(context).length > 0) {
      context.fixesKnownVulnerability = await this.fixesKnownVulnerability(context);
    }

    const findings: Finding[] = [];
    for (const rule of RULES) findings.push(...rule(context));
    findings.push(
      ...lookalike({
        ecosystem,
        name,
        weeklyDownloads,
        established: context.established,
        base: this.base,
        limits: this.limits,
      }).map((f) => ({ ...f, path })),
    );
    return { findings, version: queried };
  }

  /**
   * A API de downloads do npm limita requisições (429 numa árvore de centenas de
   * pacotes), e o número só muda a decisão de pacote novo ou de nome parecido.
   */
  private downloadsMatter(
    request: PackageRequest,
    metadata: PackageMetadata | null,
    now: Date,
  ): boolean {
    const { ecosystem, name } = request;
    if (ecosystem !== "npm" || this.isPopular(request)) return false;
    const created = metadata?.createdAt;
    const age = created ? (now.getTime() - created.getTime()) / DAY : null;
    if (age !== null && age < this.limits.newPackageMaxAgeDays) return true;
    const resembles = lookalike({
      ecosystem,
      name,
      weeklyDownloads: null,
      established: isEstablished(metadata, now, this.limits),
      base: this.base,
      limits: this.limits,
    });
    return resembles.length > 0;
  }

  /** A versão recente some com uma falha comum que a versão madura tem. */
  private async fixesKnownVulnerability(context: RuleContext): Promise<boolean> {
    const fresh = context.requestedExact ?? (context.escapesCutoff ? context.resolved : null);
    if (!fresh || !context.mature || fresh === context.mature) return false;
    const fixed = (vulns: Vulnerability[]) => vulns.filter((v) => !v.withdrawn && !isMalware(v));
    const old = fixed(
      await this.vulns({
        ecosystem: context.request.ecosystem,
        name: context.request.name,
        version: context.mature,
      }),
    );
    if (old.length === 0) return false;
    const still = new Set(fixed(context.versionVulns).map((v) => v.id));
    return old.some((v) => !still.has(v.id));
  }

  /** Antigo e com várias versões. Sem resposta do registry, não é. */
  async isEstablished(request: Pick<PackageRequest, "ecosystem" | "name">): Promise<boolean> {
    const client = request.ecosystem === "npm" ? this.npm : this.pypi;
    try {
      return isEstablished(await client.metadata(request.name), this.now(), this.limits);
    } catch {
      return false;
    }
  }

  isPopular(request: Pick<PackageRequest, "ecosystem" | "name">): boolean {
    const { ecosystem, name } = request;
    return this.base.popular(ecosystem).get(canonicalName(ecosystem, name)) !== undefined;
  }

  private verdict(request: PackageRequest, findings: Finding[], offline: boolean): Verdict {
    const verdict: Verdict = {
      decision: findings.length > 0 ? "deny" : "allow",
      findings,
      offline,
    };
    const suggestion = suggestionFor(findings, request.ecosystem, this.base, this.limits);
    if (suggestion) verdict.suggestion = suggestion;
    return verdict;
  }
}

function unverifiable(request: PackageRequest, path: string[], evidence: Evidence): Finding {
  return { code: "UNVERIFIABLE", package: request.name, path, evidence };
}

function isEstablished(metadata: PackageMetadata | null, now: Date, limits: Limits): boolean {
  if (!metadata?.exists || !metadata.createdAt) return false;
  const age = (now.getTime() - metadata.createdAt.getTime()) / DAY;
  return (
    age >= limits.establishedMinAgeDays && metadata.versions.size >= limits.establishedMinVersions
  );
}

const osvKey = (q: OsvQuery) => `${q.ecosystem} ${q.name} ${q.version ?? ""}`;
