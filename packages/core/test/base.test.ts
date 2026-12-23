import { describe, expect, it } from "vitest";
import { defaultLocalBase, isMaliciousVersion } from "../src/base/local-base.ts";
import { DEFAULT_LIMITS } from "../src/limits.ts";
import { lookalike } from "../src/rules/lookalike.ts";

// Testes contra a base embarcada (packages/core/data), gerada por scripts/update-base.ts.
const base = defaultLocalBase();

describe("base local embarcada", () => {
  it("tem os populares dos casos da SPEC", () => {
    for (const name of ["axios", "preact", "react"]) {
      expect(base.popular("npm").get(name), name).toBeDefined();
    }
    for (const name of ["requests", "scikit-learn", "opencv-python"]) {
      expect(base.popular("pypi").get(name), name).toBeDefined();
    }
  });

  it("tem os maliciosos dos casos da SPEC", () => {
    expect(base.malicious("npm", "axois")).toEqual({ whole: true, versions: [] });
    expect(base.malicious("npm", "axiosqqq")?.whole).toBe(true);
    const axios = base.malicious("npm", "axios");
    expect(axios?.whole).toBe(false);
    expect(axios && isMaliciousVersion(axios, "1.14.1")).toBe(true);
    expect(axios && isMaliciousVersion(axios, "1.23.0")).toBe(false);
  });

  it("nenhum pacote popular está condenado inteiro", () => {
    for (const ecosystem of ["npm", "pypi"] as const) {
      const condemned = base
        .popular(ecosystem)
        .entries.filter((e) => base.malicious(ecosystem, e.canonical)?.whole === true)
        .map((e) => e.name);
      expect(condemned, ecosystem).toEqual([]);
    }
  });

  it("axxios é LOOKALIKE de axios com a base real; preact não é de react", () => {
    const check = (name: string, weeklyDownloads: number | null) =>
      lookalike({ ecosystem: "npm", name, weeklyDownloads, base, limits: DEFAULT_LIMITS });
    expect(check("axxios", 8)[0]?.evidence.target).toBe("axios");
    expect(check("preact", 64_016_317)).toEqual([]);
  });
});
