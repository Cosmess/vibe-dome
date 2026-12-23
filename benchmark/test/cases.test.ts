import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  type BenchmarkCase,
  loadJsonFiles,
  SPEC_TABLE_CASES,
  validateCase,
  validateFixture,
} from "../src/cases.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const casesDir = join(root, "cases");
const fixturesDir = join(root, "fixtures");

const cases = loadJsonFiles(casesDir);
const fixtures = loadJsonFiles(fixturesDir);

describe("casos de benchmark", () => {
  it("existem casos", () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases.map((c) => [basename(c.file), c.value]))("%s tem formato válido", (file, value) => {
    expect(validateCase(value, file, fixturesDir)).toEqual([]);
  });

  it("ids são únicos", () => {
    const ids = cases.map((c) => (c.value as BenchmarkCase).id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("todos os casos da tabela da SPEC existem e são reais", () => {
    const byId = new Map(cases.map((c) => [(c.value as BenchmarkCase).id, c.value]));
    for (const id of SPEC_TABLE_CASES) {
      const found = byId.get(id) as BenchmarkCase | undefined;
      expect(found, id).toBeDefined();
      expect(found?.origin, id).toBe("real");
    }
  });

  it("toda fixture gravada é usada por algum caso real", () => {
    const used = new Set(
      cases.flatMap((c) => {
        const value = c.value as BenchmarkCase;
        return value.origin === "real" ? value.fixtures : [];
      }),
    );
    const unused = fixtures
      .map((f) => relative(fixturesDir, f.file).split("\\").join("/"))
      .filter((path) => !used.has(path));
    expect(unused).toEqual([]);
  });
});

describe("fixtures gravadas", () => {
  it.each(fixtures.map((f) => [relative(fixturesDir, f.file), f.value]))(
    "%s tem formato válido",
    (_file, value) => {
      expect(validateFixture(value)).toEqual([]);
    },
  );

  it("nenhuma fixture aponta para tarball ou wheel (regra 6)", () => {
    const urls = fixtures.map((f) => String((f.value as { url: unknown }).url));
    for (const url of urls) {
      expect(url).not.toMatch(/\.(tgz|tar\.gz|whl|zip)$|\/-\//);
    }
  });
});

describe("validador", () => {
  it("recusa allow com código e deny sem sugestão quando exigida", () => {
    const errors = validateCase(
      {
        id: "x",
        kind: "package",
        origin: "synthetic",
        description: "d",
        scenario: "s",
        request: { ecosystem: "npm", name: "x", source: "registry" },
        expected: {
          online: { decision: "allow", codes: ["NOT_FOUND"] },
          offline: { decision: "deny", codes: ["LOOKALIKE"] },
        },
      },
      "x.json",
      fixturesDir,
    );
    expect(errors).toContain('expected.online: "allow" não pode ter códigos');
    expect(errors.some((e) => e.startsWith("expected.offline.suggestion"))).toBe(true);
  });

  it("recusa código desconhecido e caso real sem fixture", () => {
    const errors = validateCase(
      {
        id: "y",
        kind: "package",
        origin: "real",
        description: "d",
        request: { ecosystem: "npm", name: "y", source: "registry" },
        facts: { checkedAt: "2026-12-23", notes: "n" },
        fixtures: ["npm/nao-existe.json"],
        expected: {
          online: { decision: "deny", codes: ["MAYBE"] },
          offline: { decision: "deny", codes: ["UNVERIFIABLE"] },
        },
      },
      "y.json",
      fixturesDir,
    );
    expect(errors).toContain('expected.online.codes: código desconhecido "MAYBE"');
    expect(errors).toContain('fixtures: arquivo inexistente "npm/nao-existe.json"');
  });
});
