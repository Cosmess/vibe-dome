import { describe, expect, it } from "vitest";
import { canonicalName, editDistance, impostorAffix, skeleton, splitScope } from "../src/names.ts";

describe("canonicalName", () => {
  it("normaliza PyPI pela PEP 503", () => {
    expect(canonicalName("pypi", "Speech_Recognition")).toBe("speech-recognition");
    expect(canonicalName("pypi", "zope.interface")).toBe("zope-interface");
    expect(canonicalName("pypi", "a__-.b")).toBe("a-b");
  });

  it("no npm só passa para minúsculas", () => {
    expect(canonicalName("npm", "Lodash.Merge")).toBe("lodash.merge");
  });
});

describe("splitScope", () => {
  it("separa escopo e nome", () => {
    expect(splitScope("@types/node")).toEqual({ scope: "types", name: "node" });
    expect(splitScope("axios")).toEqual({ scope: null, name: "axios" });
  });
});

describe("editDistance", () => {
  it.each([
    ["axios", "axios", 0],
    ["axxios", "axios", 1],
    ["axois", "axios", 1],
    ["axio", "axios", 1],
    ["react", "preact", 1],
    ["lodash", "lodahs", 1],
    ["express", "expresss", 1],
  ])("%s ↔ %s = %i", (a, b, expected) => {
    expect(editDistance(a, b, 2)).toBe(expected);
  });

  it("para cedo além do máximo", () => {
    expect(editDistance("axios", "zzzzzzzz", 1)).toBe(2);
    expect(editDistance("abc", "xyz", 1)).toBe(2);
  });
});

describe("skeleton", () => {
  it("unifica separadores e caracteres parecidos", () => {
    expect(skeleton("lodash")).toBe(skeleton("1odash"));
    expect(skeleton("react-dom")).toBe(skeleton("reactdom"));
    expect(skeleton("modern")).toBe(skeleton("rnodern"));
    expect(skeleton("express")).not.toBe(skeleton("expressjs"));
  });
});

describe("impostorAffix", () => {
  it("reconhece prefixo e sufixo de imitação", () => {
    expect(impostorAffix("node-axios", "axios")).toBe("node-");
    expect(impostorAffix("axios-js", "axios")).toBe("-js");
    expect(impostorAffix("axios-retry", "axios")).toBeNull();
  });
});
