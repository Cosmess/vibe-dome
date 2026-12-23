import { describe, expect, it } from "vitest";
import { exactVersion, rangeMatcher } from "../src/ranges.ts";

const npm = (range: string | undefined, version: string) =>
  rangeMatcher("npm", range)?.(version) ?? "não entendida";
const pypi = (range: string | undefined, version: string) =>
  rangeMatcher("pypi", range)?.(version) ?? "não entendida";

describe("ranges do npm", () => {
  it.each([
    ["^1.2.3", "1.9.0", true],
    ["^1.2.3", "2.0.0", false],
    ["^1.2.3", "1.2.2", false],
    ["^0.2.3", "0.2.9", true],
    ["^0.2.3", "0.3.0", false],
    ["^0.0.3", "0.0.4", false],
    ["~1.2.3", "1.2.9", true],
    ["~1.2.3", "1.3.0", false],
    ["1.x", "1.99.0", true],
    ["1", "2.0.0", false],
    [">=1.0.0 <2.0.0", "1.5.0", true],
    [">= 1.0.0 < 2.0.0", "2.0.0", false],
    ["1.0.0 - 1.4.0", "1.4.0", true],
    ["1.0.0 - 1.4", "1.4.9", true],
    ["^1.0.0 || ^3.0.0", "3.1.0", true],
    ["^1.0.0 || ^3.0.0", "2.1.0", false],
    ["*", "5.0.0", true],
    ["latest", "5.0.0", true],
    ["1.14.1", "1.14.1", true],
    ["1.14.1", "1.14.2", false],
  ])("%s com %s = %s", (range, version, expected) => {
    expect(npm(range, version)).toBe(expected);
  });

  it("pré-lançamento só entra se a faixa citar um", () => {
    expect(npm("^1.0.0", "1.5.0-beta.1")).toBe(false);
    expect(npm(undefined, "2.0.0-rc.1")).toBe(false);
    expect(npm("^1.5.0-beta.0", "1.5.0-beta.1")).toBe(true);
  });

  it("devolve null para sintaxe não entendida", () => {
    expect(rangeMatcher("npm", "^banana")).toBeNull();
  });
});

describe("especificadores da PEP 440", () => {
  it.each([
    [">=2.0,<3", "2.31.0", true],
    [">=2.0,<3", "3.0", false],
    ["==2.31.0", "2.31.0", true],
    ["==2.*", "2.5.1", true],
    ["!=2.30.0", "2.30.0", false],
    ["~=2.31", "2.99", true],
    ["~=2.31", "3.0", false],
    ["~=2.31.0", "2.32.0", false],
  ])("%s com %s = %s", (spec, version, expected) => {
    expect(pypi(spec, version)).toBe(expected);
  });

  it("pré-lançamento fica fora por padrão", () => {
    expect(pypi(undefined, "3.0rc1")).toBe(false);
    expect(pypi(">=2", "3.0rc1")).toBe(false);
    expect(pypi(">=3.0rc1", "3.0rc2")).toBe(true);
  });

  it("devolve null para sintaxe não entendida", () => {
    expect(rangeMatcher("pypi", "2.31.0")).toBeNull();
  });
});

describe("exactVersion", () => {
  it("reconhece versão exata", () => {
    expect(exactVersion("npm", "1.14.1")).toBe("1.14.1");
    expect(exactVersion("npm", "=1.14.1")).toBe("1.14.1");
    expect(exactVersion("npm", "^1.14.1")).toBeNull();
    expect(exactVersion("pypi", "==2.31.0")).toBe("2.31.0");
    expect(exactVersion("pypi", ">=2.31.0")).toBeNull();
    expect(exactVersion("pypi", "==2.*")).toBeNull();
    expect(exactVersion("npm", undefined)).toBeNull();
  });
});
