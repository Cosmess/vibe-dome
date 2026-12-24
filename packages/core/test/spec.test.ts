import { describe, expect, it } from "vitest";
import { parseSpec, SpecError } from "../src/spec.ts";

describe("parseSpec npm", () => {
  it.each([
    ["axios", { name: "axios", source: "registry" }],
    ["axios@1.14.1", { name: "axios", range: "1.14.1", source: "registry" }],
    ["axios@^1", { name: "axios", range: "^1", source: "registry" }],
    ["axios@latest", { name: "axios", range: "latest", source: "registry" }],
    ["@types/node", { name: "@types/node", source: "registry" }],
    ["@types/node@22", { name: "@types/node", range: "22", source: "registry" }],
    ["x@npm:axxios@1.0.0", { name: "axxios", range: "1.0.0", source: "registry" }],
    ["github:someone/some-repo", { name: "github:someone/some-repo", source: "git" }],
    ["someone/some-repo", { name: "someone/some-repo", source: "git" }],
    ["git+https://github.com/a/b.git", { name: "git+https://github.com/a/b.git", source: "git" }],
    ["https://example.com/x-1.0.0.tgz", { name: "https://example.com/x-1.0.0.tgz", source: "url" }],
    ["./local-lib", { name: "./local-lib", source: "file" }],
    ["file:../lib", { name: "file:../lib", source: "file" }],
    ["x@github:a/b", { name: "x@github:a/b", source: "git" }],
  ])("%s", (text, expected) => {
    expect(parseSpec("npm", text)).toEqual({ ecosystem: "npm", ...expected });
  });

  it.each(["", "Axios Lib", "x@1.0.0\nrm", "x@a:b"])("recusa %j", (text) => {
    expect(() => parseSpec("npm", text)).toThrow(SpecError);
  });
});

describe("parseSpec PyPI", () => {
  it.each([
    ["requests", { name: "requests", source: "registry" }],
    ["requests==2.31.0", { name: "requests", range: "==2.31.0", source: "registry" }],
    ["requests >= 2.31, < 3", { name: "requests", range: ">=2.31,<3", source: "registry" }],
    [
      "flask[async]==3.1.3",
      { name: "flask", range: "==3.1.3", extras: ["async"], source: "registry" },
    ],
    ['numpy; python_version >= "3.11"', { name: "numpy", source: "registry" }],
    ["x @ https://evil.example/x.whl", { name: "x", source: "url" }],
    ["x @ git+https://github.com/a/b", { name: "x", source: "git" }],
    ["git+https://github.com/a/b", { name: "git+https://github.com/a/b", source: "git" }],
    ["./dist/x-1.0-py3-none-any.whl", { name: "./dist/x-1.0-py3-none-any.whl", source: "file" }],
  ])("%s", (text, expected) => {
    expect(parseSpec("pypi", text)).toEqual({ ecosystem: "pypi", ...expected });
  });

  it.each(["", "-r", "requests===", "requests~>2", "requests==2\n--index-url x"])(
    "recusa %j",
    (text) => {
      expect(() => parseSpec("pypi", text)).toThrow(SpecError);
    },
  );
});
