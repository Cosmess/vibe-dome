import { describe, expect, it } from "vitest";
import { isMaliciousVersion } from "../src/base/local-base.ts";
import { compareVersions, versionMatchesToken } from "../src/versions.ts";

describe("compareVersions", () => {
  it.each([
    ["1.0.0", "1.0.1", -1],
    ["1.10.0", "1.9.0", 1],
    ["1.2.11", "1.2.11", 0],
    ["1.0.0-rc.1", "1.0.0", -1],
    ["1.0.0-rc.2", "1.0.0-rc.10", -1],
    ["2.0", "2.0.0", 0],
    ["1.0rc1", "1.0", -1],
    ["1.0a1", "1.0b1", -1],
    ["v1.2.3", "1.2.3", 0],
  ])("%s vs %s", (a, b, sign) => {
    expect(Math.sign(compareVersions(a, b))).toBe(sign);
  });
});

describe("versionMatchesToken", () => {
  it("compara versão exata", () => {
    expect(versionMatchesToken("1.14.1", "1.14.1")).toBe(true);
    expect(versionMatchesToken("1.14.0", "1.14.1")).toBe(false);
  });

  it("respeita os limites das faixas", () => {
    expect(versionMatchesToken("1.0.0", "[1.0.0,1.2.11)")).toBe(true);
    expect(versionMatchesToken("1.2.10", "[1.0.0,1.2.11)")).toBe(true);
    expect(versionMatchesToken("1.2.11", "[1.0.0,1.2.11)")).toBe(false);
    expect(versionMatchesToken("1.2.11", "[1.0.0,1.2.11]")).toBe(true);
    expect(versionMatchesToken("0.9.0", "[1.0.0,1.2.11)")).toBe(false);
    expect(versionMatchesToken("9.0.0", "[2.0.0,)")).toBe(true);
  });
});

describe("isMaliciousVersion", () => {
  it("pacote inteiro vale para qualquer versão, inclusive sem versão", () => {
    expect(isMaliciousVersion({ whole: true, versions: [] }, undefined)).toBe(true);
  });

  it("popular sequestrado só condena as versões afetadas (axios, fsevents)", () => {
    const axios = { whole: false, versions: ["0.30.4", "1.14.1"] };
    expect(isMaliciousVersion(axios, "1.14.1")).toBe(true);
    expect(isMaliciousVersion(axios, "1.23.0")).toBe(false);
    expect(isMaliciousVersion(axios, undefined)).toBe(false);
    const fsevents = { whole: false, versions: ["[1.0.0,1.2.11)"] };
    expect(isMaliciousVersion(fsevents, "1.2.9")).toBe(true);
    expect(isMaliciousVersion(fsevents, "2.3.3")).toBe(false);
  });
});
