import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../src/limits.ts";
import type { PackageMetadata, VersionInfo } from "../src/metadata.ts";
import { resolveVersion } from "../src/resolve.ts";

const NOW = new Date("2026-12-23T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

function meta(
  versions: Record<string, number>,
  options: { latest?: string; yanked?: string[]; ecosystem?: "npm" | "pypi" } = {},
): PackageMetadata {
  const map = new Map<string, VersionInfo>();
  for (const [version, age] of Object.entries(versions)) {
    map.set(version, {
      publishedAt: daysAgo(age),
      deprecated: false,
      yanked: options.yanked?.includes(version) ?? false,
      hasInstallScript: false,
      hasWheel: true,
    });
  }
  return {
    ecosystem: options.ecosystem ?? "npm",
    name: "x",
    exists: true,
    createdAt: daysAgo(1000),
    versions: map,
    removedVersions: new Set(),
    latest: options.latest ?? Object.keys(versions).at(-1) ?? null,
    unpublished: false,
  };
}

const resolve = (m: PackageMetadata, range?: string) =>
  resolveVersion(m, range, NOW, DEFAULT_LIMITS);

describe("resolveVersion", () => {
  it("sem faixa, a latest madura", () => {
    expect(resolve(meta({ "1.0.0": 100, "1.1.0": 10 })).resolved).toBe("1.1.0");
  });

  it("latest recente demais: a maior madura abaixo dela", () => {
    const r = resolve(meta({ "1.0.0": 100, "1.1.0": 10, "1.2.0": 1 }));
    expect(r).toMatchObject({ resolved: "1.1.0", mature: "1.1.0", escapesCutoff: false });
  });

  it("sem faixa, respeita a dist-tag mesmo com versão maior publicada", () => {
    const r = resolve(meta({ "1.0.0": 100, "2.0.0-beta.1": 50, "0.9.9": 20 }, { latest: "1.0.0" }));
    expect(r.resolved).toBe("1.0.0");
  });

  it("faixa atendida só por versão recente escapa do corte", () => {
    const r = resolve(meta({ "1.0.0": 100, "2.0.0": 1 }), "^2.0.0");
    expect(r).toMatchObject({ resolved: "2.0.0", mature: null, escapesCutoff: true });
  });

  it("versão exata pedida, com a madura como alternativa", () => {
    const r = resolve(meta({ "4.1.3": 40, "4.2.0": 1 }), "4.2.0");
    expect(r).toMatchObject({ requestedExact: "4.2.0", resolved: "4.2.0", mature: "4.1.3" });
  });

  it("versão exata que não existe não resolve", () => {
    const r = resolve(meta({ "1.0.0": 100 }), "9.9.9");
    expect(r).toMatchObject({ requestedExact: "9.9.9", resolved: null });
  });

  it("PyPI ignora yanked na faixa", () => {
    const m = meta(
      { "2.0": 100, "2.1": 50 },
      { yanked: ["2.1"], ecosystem: "pypi", latest: "2.0" },
    );
    expect(resolve(m, ">=2.0").resolved).toBe("2.0");
  });

  it("faixa que o leitor não entende", () => {
    expect(resolve(meta({ "1.0.0": 100 }), "workspace:*").understood).toBe(false);
  });

  it("nenhuma versão atende", () => {
    const r = resolve(meta({ "1.0.0": 100 }), "^3.0.0");
    expect(r).toMatchObject({ understood: true, resolved: null, escapesCutoff: false });
  });
});
