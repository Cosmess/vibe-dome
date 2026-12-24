// Ramos das regras que os casos do benchmark não cobrem.

import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../../src/limits.ts";
import type { PackageMetadata, VersionInfo } from "../../src/metadata.ts";
import type { RuleContext } from "../../src/rules/context.ts";
import { freshVersion } from "../../src/rules/fresh-version.ts";
import { installScript } from "../../src/rules/install-script.ts";
import { knownMalware } from "../../src/rules/known-malware.ts";
import { newPackage } from "../../src/rules/new-package.ts";
import { notFound } from "../../src/rules/not-found.ts";
import { removedVersion } from "../../src/rules/removed-version.ts";
import { untrustedSource } from "../../src/rules/untrusted-source.ts";
import { testBase } from "../helpers.ts";

const NOW = new Date("2026-12-23T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

function info(overrides: Partial<VersionInfo> = {}): VersionInfo {
  return {
    publishedAt: daysAgo(100),
    deprecated: false,
    yanked: false,
    hasInstallScript: false,
    hasWheel: true,
    ...overrides,
  };
}

function metadata(overrides: Partial<PackageMetadata> = {}): PackageMetadata {
  return {
    ecosystem: "npm",
    name: "pkg",
    exists: true,
    createdAt: daysAgo(500),
    versions: new Map([["1.0.0", info()]]),
    removedVersions: new Set(),
    latest: "1.0.0",
    unpublished: false,
    ...overrides,
  };
}

function context(overrides: Partial<RuleContext> = {}): RuleContext {
  return {
    request: { ecosystem: "npm", name: "pkg", source: "registry" },
    path: ["pkg"],
    metadata: metadata(),
    resolved: "1.0.0",
    requestedExact: null,
    mature: "1.0.0",
    escapesCutoff: false,
    weeklyDownloads: 50,
    versionVulns: [],
    packageVulns: [],
    popular: false,
    established: false,
    scriptsEnabled: false,
    fixesKnownVulnerability: false,
    base: testBase(),
    limits: DEFAULT_LIMITS,
    now: NOW,
    ...overrides,
  };
}

const codes = (findings: { code: string }[]) => findings.map((f) => f.code);
const mal = { id: "MAL-2026-1", aliases: [], cwes: [], withdrawn: false };
const ghsa = { id: "GHSA-aaaa-bbbb-cccc", aliases: [], cwes: [], withdrawn: false };

describe("NOT_FOUND", () => {
  it("versão exata que nunca existiu", () => {
    const [f] = notFound(context({ requestedExact: "9.9.9" }));
    expect(f).toMatchObject({
      code: "NOT_FOUND",
      version: "9.9.9",
      evidence: { reason: "version" },
    });
  });

  it("versão removida não é NOT_FOUND (é REMOVED_VERSION)", () => {
    const m = metadata({ removedVersions: new Set(["0.9.0"]) });
    expect(notFound(context({ metadata: m, requestedExact: "0.9.0" }))).toEqual([]);
  });
});

describe("KNOWN_MALWARE", () => {
  it("popular com malware só em outra versão passa", () => {
    expect(knownMalware(context({ popular: true, packageVulns: [mal] }))).toEqual([]);
  });

  it("não popular com malware no histórico é condenado inteiro", () => {
    expect(codes(knownMalware(context({ packageVulns: [mal] })))).toEqual(["KNOWN_MALWARE"]);
  });

  it("estabelecido só é condenado na versão afetada", () => {
    const base = testBase({ maliciousNpm: "pkg\n" });
    const hijacked = { established: true, packageVulns: [mal], base };
    expect(knownMalware(context(hijacked))).toEqual([]);
    expect(codes(knownMalware(context({ ...hijacked, versionVulns: [mal] })))).toEqual([
      "KNOWN_MALWARE",
    ]);
    // Sem saber a versão, o pacote inteiro continua condenado.
    expect(codes(knownMalware(context({ ...hijacked, resolved: null })))).toEqual([
      "KNOWN_MALWARE",
    ]);
  });

  it("vulnerabilidade comum não bloqueia", () => {
    expect(knownMalware(context({ versionVulns: [ghsa], packageVulns: [ghsa] }))).toEqual([]);
  });

  it("CWE-506 conta como malware", () => {
    const vuln = { ...ghsa, cwes: ["CWE-506"] };
    expect(codes(knownMalware(context({ versionVulns: [vuln] })))).toEqual(["KNOWN_MALWARE"]);
  });

  it("registro retirado não conta", () => {
    const vuln = { ...mal, withdrawn: true };
    expect(knownMalware(context({ versionVulns: [vuln] }))).toEqual([]);
  });

  it("versão listada na base local", () => {
    const base = testBase({ maliciousNpm: "pkg\t1.0.0\n" });
    const [f] = knownMalware(context({ base, popular: true }));
    expect(f).toMatchObject({ code: "KNOWN_MALWARE", version: "1.0.0" });
  });
});

describe("NEW_PACKAGE", () => {
  it("novo, mas com muitos downloads, passa", () => {
    const m = metadata({ createdAt: daysAgo(5) });
    expect(newPackage(context({ metadata: m, weeklyDownloads: 5000 }))).toEqual([]);
  });

  it("PyPI novo e fora dos populares", () => {
    const m = metadata({ ecosystem: "pypi", createdAt: daysAgo(5) });
    const request = { ecosystem: "pypi" as const, name: "pkg", source: "registry" as const };
    expect(codes(newPackage(context({ request, metadata: m, weeklyDownloads: null })))).toEqual([
      "NEW_PACKAGE",
    ]);
  });

  it("antigo passa", () => {
    expect(newPackage(context({ weeklyDownloads: 1 }))).toEqual([]);
  });
});

describe("FRESH_VERSION", () => {
  const fresh = metadata({
    versions: new Map([
      ["1.0.0", info()],
      ["1.1.0", info({ publishedAt: daysAgo(1) })],
    ]),
  });

  it("resolução que escapa do corte", () => {
    const [f] = freshVersion(
      context({ metadata: fresh, resolved: "1.1.0", mature: null, escapesCutoff: true }),
    );
    expect(f).toMatchObject({ code: "FRESH_VERSION", version: "1.1.0" });
  });

  it("corrige falha conhecida: passa", () => {
    const c = context({ metadata: fresh, requestedExact: "1.1.0", fixesKnownVulnerability: true });
    expect(freshVersion(c)).toEqual([]);
  });

  it("versão exata madura passa", () => {
    expect(freshVersion(context({ metadata: fresh, requestedExact: "1.0.0" }))).toEqual([]);
  });
});

describe("REMOVED_VERSION", () => {
  it("yanked no PyPI, pedida explicitamente", () => {
    const m = metadata({ ecosystem: "pypi", versions: new Map([["2.0", info({ yanked: true })]]) });
    const [f] = removedVersion(context({ metadata: m, requestedExact: "2.0" }));
    expect(f).toMatchObject({ code: "REMOVED_VERSION", evidence: { reason: "yanked" } });
  });
});

describe("INSTALL_SCRIPT", () => {
  const scripted = metadata({ versions: new Map([["1.0.0", info({ hasInstallScript: true })]]) });

  it("npm com script, mas com scripts desligados, passa", () => {
    expect(installScript(context({ metadata: scripted }))).toEqual([]);
  });

  it("npm com script e scripts religados", () => {
    expect(codes(installScript(context({ metadata: scripted, scriptsEnabled: true })))).toEqual([
      "INSTALL_SCRIPT",
    ]);
  });
});

describe("UNTRUSTED_SOURCE", () => {
  it.each(["git", "url", "file"] as const)("%s", (source) => {
    expect(codes(untrustedSource({ ecosystem: "npm", name: "x", source }))).toEqual([
      "UNTRUSTED_SOURCE",
    ]);
  });

  it("registry passa", () => {
    expect(untrustedSource({ ecosystem: "npm", name: "x", source: "registry" })).toEqual([]);
  });
});
