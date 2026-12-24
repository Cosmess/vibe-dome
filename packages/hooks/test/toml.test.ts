import { describe, expect, it } from "vitest";
import { get, parseToml, strings, TomlError } from "../src/project/toml.ts";

const json = (text: string) => JSON.parse(JSON.stringify(parseToml(text)));

describe("leitor de TOML", () => {
  it("lê um pyproject.toml comum", () => {
    const doc = parseToml(`# projeto
[project]
name = "app" # nome
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
  "fastapi[standard]>=0.115", # web
  'uvicorn',
]

[project.optional-dependencies]
dev = ["pytest"]

[tool.ruff]
line-length = 100
exclude = [".venv"]

[[tool.uv.index]]
name = "a"
url = "https://a"

[[tool.uv.index]]
name = "b"
`);
    expect(strings(get(doc, "project", "dependencies"))).toEqual([
      "fastapi[standard]>=0.115",
      "uvicorn",
    ]);
    expect(strings(get(doc, "project", "optional-dependencies", "dev"))).toEqual(["pytest"]);
    expect(get(doc, "tool", "uv", "index")).toHaveLength(2);
  });

  it.each([
    ['a.b."c.d" = 1', { a: { b: { "c.d": "1" } } }],
    ['x = { git = "https://g", rev = "1" }', { x: { git: "https://g", rev: "1" } }],
    ['x = """\na\\\n   b"""', { x: "ab" }],
    ["x = '''\nc:\\d'''", { x: "c:\\d" }],
    ['x = "\\u0041\\t"', { x: "A\t" }],
    ["x = 2026-12-24 10:00:00\ny = true", { x: "2026-12-24 10:00:00", y: "true" }],
    ["\uFEFFx = 1\r\ny = 2\r\n", { x: "1", y: "2" }],
    ["x = [[1, 2], []]", { x: [["1", "2"], []] }],
  ])("lê %j", (text, expected) => {
    expect(json(text)).toEqual(expected);
  });

  it.each([
    "x = ",
    'x = "a',
    "x = [1",
    "x = 1 2 3",
    "x = 1\nx = 2",
    "[a",
    "x 1",
    '"a" = "\\q"',
    "a = 1\n[a.b]\n",
  ])("recusa %j", (text) => {
    expect(() => parseToml(text)).toThrow(TomlError);
  });

  it("`__proto__` é só uma chave", () => {
    parseToml("[__proto__]\ndependencies = ['x']");
    expect(({} as Record<string, unknown>).dependencies).toBeUndefined();
  });
});
