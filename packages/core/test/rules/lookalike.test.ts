import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../../src/limits.ts";
import { lookalike } from "../../src/rules/lookalike.ts";
import { testBase } from "../helpers.ts";

const base = testBase({
  npm: [
    ["axios", 151_491_174],
    ["react", 298_318_649],
    ["preact", 64_016_317],
    ["lodash", 90_000_000],
    ["glob", 250_000_000],
    ["ms", 300_000_000],
    ["@types/node", 200_000_000],
    ["@babel/core", 60_000_000],
  ],
  pypi: [
    ["requests", 1_200_000_000],
    ["numpy", 900_000_000],
  ],
});

const check = (name: string, weeklyDownloads: number | null, ecosystem: "npm" | "pypi" = "npm") =>
  lookalike({ ecosystem, name, weeklyDownloads, base, limits: DEFAULT_LIMITS });

describe("LOOKALIKE", () => {
  it("bloqueia axxios e sugere axios (caso da SPEC)", () => {
    const [finding] = check("axxios", 8);
    expect(finding?.code).toBe("LOOKALIKE");
    expect(finding?.evidence).toMatchObject({ target: "axios", method: "distance", distance: 1 });
  });

  it("decide offline sem downloads do candidato", () => {
    expect(check("axxios", null)[0]?.evidence.target).toBe("axios");
  });

  it("nunca marca pacote popular (preact não é imitação de react)", () => {
    expect(check("preact", 64_016_317)).toEqual([]);
    expect(check("axios", 151_491_174)).toEqual([]);
    expect(check("preact", null)).toEqual([]);
  });

  it("não marca candidato com uso relevante", () => {
    expect(check("axxios", 50_000)).toEqual([]);
    expect(check("glab", 3_000_000)).toEqual([]);
  });

  it("reconhece transposição, caractere parecido, separador e afixo", () => {
    expect(check("axois", 1_141)[0]?.evidence.target).toBe("axios");
    expect(check("1odash", 10)[0]?.evidence).toMatchObject({
      target: "lodash",
      method: "skeleton",
    });
    expect(check("lo-dash", 10)[0]?.evidence).toMatchObject({
      target: "lodash",
      method: "skeleton",
    });
    expect(check("node-axios", 10)[0]?.evidence).toMatchObject({
      target: "axios",
      method: "affix",
    });
  });

  it("é mais rigoroso com nomes curtos", () => {
    // `ms` tem 2 caracteres: distância 1 não basta.
    expect(check("mx", 10)).toEqual([]);
    expect(check("mss", 10)).toEqual([]);
    // Mas caractere parecido vale em qualquer tamanho: `rn` se lê como `m`.
    expect(check("rns", 10)[0]?.evidence).toMatchObject({ target: "ms", method: "skeleton" });
  });

  it("compara escopo e nome separadamente", () => {
    // Escopo popular tem dono: quem publica em @types é o DefinitelyTyped.
    expect(check("@types/nod", 5)).toEqual([]);
    // Organização legítima com nome de pacote popular não é imitação.
    expect(check("@heroicons/react", 5)).toEqual([]);
    expect(check("@axios/axios", 5)[0]?.evidence).toMatchObject({
      target: "axios",
      method: "scope",
    });
    expect(check("@typess/node", 5)[0]?.evidence).toMatchObject({
      target: "@types/node",
      method: "scope",
    });
    // Escopo popular com nome legítimo e distante não é imitação.
    expect(check("@types/express", 5)).toEqual([]);
  });

  it("pacote estabelecido não é imitação", () => {
    const established = (name: string) =>
      lookalike({
        ecosystem: "pypi",
        name,
        weeklyDownloads: null,
        established: true,
        base,
        limits: DEFAULT_LIMITS,
      });
    expect(established("reqests")).toEqual([]);
  });

  it("funciona no PyPI pela lista local", () => {
    expect(check("reqests", null, "pypi")[0]?.evidence.target).toBe("requests");
    expect(check("requests", null, "pypi")).toEqual([]);
    // Na PEP 503, separador diferente é o mesmo pacote.
    expect(check("Requests", null, "pypi")).toEqual([]);
  });
});
