// Leitores de árvore com saídas reais (benchmark/trees, gravadas por
// benchmark/scripts/record-trees.ts) e a resolução com um runner falso.

import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Runner } from "../src/process.ts";
import { parseRequirements, parseUvLock } from "../src/project.ts";
import { scriptsPlan } from "../src/scripts.ts";
import { npmLockKeys, parseNpmLock, resolveNpmTree, validNpmSpec } from "../src/tree/npm.ts";
import {
  parsePipReport,
  parseUvCompile,
  resolvePythonTree,
  uvLockKeys,
  validPythonSpec,
} from "../src/tree/python.ts";
import { newNodes } from "../src/tree/types.ts";

const TREES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "benchmark", "trees");
const read = (name: string) => readFileSync(join(TREES, name), "utf8");
const byName = <T extends { name: string }>(nodes: T[], name: string) =>
  nodes.filter((n) => n.name === name);

describe("package-lock real (axios, esbuild e debug@2)", () => {
  const lock = JSON.parse(read("npm-package-lock.json"));
  const nodes = parseNpmLock(lock);

  it("lê todos os pacotes, sem a raiz", () => {
    expect(nodes.length).toBe(Object.keys(lock.packages).length - 1);
    expect(nodes.every((n) => n.source === "registry")).toBe(true);
  });

  it("pedido direto tem caminho de um nome", () => {
    expect(byName(nodes, "axios")[0]?.path).toEqual(["axios"]);
  });

  it("dependência aninhada fica com o caminho do pai que a usa", () => {
    const debugs = byName(nodes, "debug");
    const root = debugs.find((d) => d.path.length === 1);
    const nested = debugs.find((d) => d.path.length > 1);
    expect(root?.version.startsWith("2.")).toBe(true);
    expect(nested?.version.startsWith("4.")).toBe(true);
    expect(nested?.path.at(-1)).toBe("debug");
    expect(nested?.path[0]).toBe("axios");
  });

  it("dependência opcional por plataforma vem pelo esbuild", () => {
    expect(byName(nodes, "@esbuild/darwin-arm64")[0]?.path).toEqual([
      "esbuild",
      "@esbuild/darwin-arm64",
    ]);
  });

  it("allowlist: o esbuild roda o script; nenhum outro tem script", () => {
    const plan = scriptsPlan(nodes, new Set(["esbuild"]));
    expect(plan.run).toHaveLength(1);
    expect(plan.run[0]?.startsWith("esbuild@")).toBe(true);
    expect(plan.skipped).toEqual([]);
    expect(scriptsPlan(nodes, new Set()).skipped).toEqual(plan.run);
  });

  it("chaves do incremental", () => {
    const keys = npmLockKeys(lock);
    expect(keys.size).toBe(new Set(nodes.map((n) => `${n.name}@${n.version}`)).size);
    expect(newNodes(nodes, keys)).toEqual([]);
  });
});

describe("package-lock: origens e formatos", () => {
  const lock = {
    lockfileVersion: 3,
    packages: {
      "": { name: "app", workspaces: ["packages/*"], dependencies: { lib: "github:a/b" } },
      "node_modules/lib": { version: "1.0.0", resolved: "git+ssh://git@github.com/a/b.git#abc" },
      "node_modules/tar": { version: "2.0.0", resolved: "https://example.com/tar-2.0.0.tgz" },
      "node_modules/ws-a": { resolved: "packages/a", link: true },
      "packages/a": { name: "ws-a", version: "0.0.1", dependencies: { tar: "^2" } },
    },
  };
  const nodes = parseNpmLock(lock);

  it("git, URL e workspace", () => {
    expect(byName(nodes, "lib")[0]?.source).toBe("git");
    expect(byName(nodes, "tar")[0]?.source).toBe("url");
    expect(byName(nodes, "ws-a")).toEqual([]);
  });

  it("dependência de workspace tem caminho a partir dele", () => {
    expect(byName(nodes, "tar")[0]?.path).toEqual(["tar"]);
  });

  it("lockfile versão 1 serve para o incremental", () => {
    const v1 = {
      lockfileVersion: 1,
      dependencies: { a: { version: "1.0.0", dependencies: { b: { version: "2.0.0" } } } },
    };
    expect([...npmLockKeys(v1)].sort()).toEqual(["a@1.0.0", "b@2.0.0"]);
    expect(() => parseNpmLock(v1)).toThrow();
  });
});

describe("relatório real do pip (requests)", () => {
  const nodes = parsePipReport(JSON.parse(read("pip-report.json")));

  it("pedido e dependências com caminho", () => {
    expect(byName(nodes, "requests")[0]?.path).toEqual(["requests"]);
    expect(byName(nodes, "idna")[0]?.path).toEqual(["requests", "idna"]);
    expect(nodes.every((n) => n.source === "registry")).toBe(true);
    expect(nodes.length).toBe(5);
  });
});

describe("saída real do uv pip compile (requests e flask)", () => {
  const nodes = parseUvCompile(read("uv-compile.txt"));

  it("raízes e anotações via em bloco", () => {
    expect(byName(nodes, "flask")[0]?.path).toEqual(["flask"]);
    expect(byName(nodes, "requests")[0]?.path).toEqual(["requests"]);
    expect(byName(nodes, "markupsafe")[0]?.path).toEqual(["flask", "markupsafe"]);
    expect(byName(nodes, "urllib3")[0]?.path).toEqual(["requests", "urllib3"]);
  });
});

describe("arquivos do projeto Python", () => {
  const uvLock = [
    "version = 1",
    "",
    "[[package]]",
    'name = "My_App"',
    'version = "0.1.0"',
    'source = { editable = "." }',
    "",
    "[[package]]",
    'name = "Requests"',
    'version = "2.34.2"',
    'source = { registry = "https://pypi.org/simple" }',
    "",
    "[[package]]",
    'name = "private"',
    'version = "1.0"',
    'source = { registry = "https://pypi.example.com/simple" }',
    "",
    "[[package]]",
    'name = "fromgit"',
    'version = "0.0.1"',
    'source = { git = "https://github.com/a/b" }',
    "",
  ].join("\n");

  it("uv.lock sem o próprio projeto e com a origem de cada pacote", () => {
    const nodes = parseUvLock(uvLock);
    expect(nodes.map((n) => [n.name, n.source])).toEqual([
      ["requests", "registry"],
      ["private", "url"],
      ["fromgit", "git"],
    ]);
    expect(uvLockKeys(uvLock).has("requests@2.34.2")).toBe(true);
  });

  it("requirements.txt: só as versões fixas", () => {
    const text =
      "Django==5.2.1  # web\nrequests>=2\nnumpy===2.3.0\n-r other.txt\nflask[async]==3.1.3\n";
    expect(parseRequirements(text).map((n) => `${n.name}@${n.version}`)).toEqual([
      "django@5.2.1",
      "numpy@2.3.0",
      "flask@3.1.3",
    ]);
  });
});

describe("validação dos pedidos antes de ir para o arquivo", () => {
  it.each([
    ["axios", undefined, true],
    ["@types/node", "^22", true],
    ["axios", ">=1 <2 || 3.x", true],
    ["axios", "github:axios/axios", false],
    ["x", "npm:evil@1", false],
    ["../x", undefined, false],
  ])("npm %s %s", (name, range, ok) => {
    expect(validNpmSpec(range === undefined ? { name } : { name, range })).toBe(ok);
  });

  it.each([
    ["requests", ">=2.31,<3", true],
    ["requests", "==2.*", true],
    ["requests", "\n--index-url https://evil", false],
    ["requests", " @ https://evil/x.whl", false],
    ["-r", undefined, false],
  ])("PyPI %s %s", (name, range, ok) => {
    expect(validPythonSpec(range === undefined ? { name } : { name, range })).toBe(ok);
  });
});

describe("resolução com runner falso", () => {
  const before = new Date("2026-12-20T23:30:00Z");

  it("npm: opções seguras, pedido no package.json e lockfile do projeto", async () => {
    const calls: { command: string; args: string[] }[] = [];
    let manifest: Record<string, unknown> = {};
    const runner: Runner = async (command, args, { cwd }) => {
      calls.push({ command, args });
      manifest = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
      await writeFile(join(cwd, "package-lock.json"), read("npm-package-lock.json"));
      return { code: 0, stdout: "", stderr: "" };
    };
    const tree = await resolveNpmTree({
      specs: [{ name: "axios", range: "^1.0.0" }],
      before,
      runner,
      timeoutMs: 1000,
    });
    expect(calls[0]?.command).toBe("npm");
    expect(calls[0]?.args).toEqual(
      expect.arrayContaining([
        "install",
        "--package-lock-only",
        "--ignore-scripts",
        "--before=2026-12-20T23:30:00.000Z",
        "--registry=https://registry.npmjs.org/",
      ]),
    );
    expect(manifest.dependencies).toEqual({ axios: "^1.0.0" });
    expect(tree.nodes.length).toBeGreaterThan(0);
    expect(tree.previous.size).toBe(0);
  });

  it("npm: falha do gerenciador vira erro de resolução", async () => {
    const runner: Runner = async () => ({ code: 1, stdout: "", stderr: "npm error ETARGET" });
    await expect(
      resolveNpmTree({ specs: [{ name: "axios" }], before, runner, timeoutMs: 1000 }),
    ).rejects.toThrow(/ETARGET/);
  });

  it("npm 12: tarball recusado do próprio registry é repetido; de outro endereço, não", async () => {
    const attempt = async (host: string) => {
      const extras: boolean[] = [];
      const runner: Runner = async (_command, args, { cwd }) => {
        extras.push(args.includes("--allow-remote=all"));
        if (extras.length === 1) {
          const stderr = `npm error code EALLOWREMOTE\nnpm error Refusing to fetch "https://${host}/a/-/a-1.0.0.tgz"`;
          return { code: 1, stdout: "", stderr };
        }
        await writeFile(join(cwd, "package-lock.json"), read("npm-package-lock.json"));
        return { code: 0, stdout: "", stderr: "" };
      };
      const specs = [{ name: "axios" }];
      const tree = resolveNpmTree({ specs, before, runner, timeoutMs: 1000 });
      return { tree: await tree.catch((e: Error) => e), extras };
    };
    expect((await attempt("registry.npmjs.org")).extras).toEqual([false, true]);
    const other = await attempt("x.dev");
    expect(other.extras).toEqual([false]);
    expect(other.tree).toBeInstanceOf(Error);
  });

  it("npm: pedido inválido nem chega ao gerenciador", async () => {
    const runner: Runner = async () => {
      throw new Error("não devia rodar");
    };
    await expect(
      resolveNpmTree({
        specs: [{ name: "x", range: "file:../x" }],
        before,
        runner,
        timeoutMs: 1000,
      }),
    ).rejects.toThrow(/inválido/);
  });

  it("pip: só wheels, isolado, com corte de data quando o pip tem a opção", async () => {
    const calls: string[][] = [];
    const runner: Runner = async (command, args) => {
      calls.push([command, ...args]);
      if (args.includes("--help"))
        return { code: 0, stdout: "--uploaded-prior-to <x>", stderr: "" };
      const report = args[args.indexOf("--report") + 1] as string;
      await writeFile(report, read("pip-report.json"));
      return { code: 0, stdout: "", stderr: "" };
    };
    const tree = await resolvePythonTree({
      specs: [{ name: "requests" }],
      tool: "pip",
      pip: ["/venv/bin/python", "-m", "pip"],
      before,
      runner,
      timeoutMs: 1000,
    });
    const install = calls.find((c) => c.includes("--dry-run")) as string[];
    expect(install.slice(0, 3)).toEqual(["/venv/bin/python", "-m", "pip"]);
    expect(install).toEqual(
      expect.arrayContaining([
        "--isolated",
        "--only-binary",
        ":all:",
        "--uploaded-prior-to",
        "2026-12-20T23:30:00Z",
        "--index-url",
        "https://pypi.org/simple",
      ]),
    );
    expect(tree.nodes.map((n) => n.name)).toContain("requests");
  });

  it("pip sem a opção de corte: resolve sem ela", async () => {
    const calls: string[][] = [];
    const runner: Runner = async (command, args) => {
      calls.push([command, ...args]);
      if (args.includes("--help")) return { code: 0, stdout: "--dry-run", stderr: "" };
      await writeFile(args[args.indexOf("--report") + 1] as string, read("pip-report.json"));
      return { code: 0, stdout: "", stderr: "" };
    };
    await resolvePythonTree({
      specs: [{ name: "requests" }],
      tool: "pip",
      pip: ["/old/python", "-m", "pip"],
      before,
      runner,
      timeoutMs: 1000,
    });
    expect(calls.find((c) => c.includes("--dry-run"))).not.toContain("--uploaded-prior-to");
  });

  it("uv: compile com exclude-newer e só wheels", async () => {
    const calls: string[][] = [];
    const runner: Runner = async (command, args) => {
      calls.push([command, ...args]);
      return { code: 0, stdout: read("uv-compile.txt"), stderr: "" };
    };
    const tree = await resolvePythonTree({
      specs: [{ name: "flask" }, { name: "requests" }],
      tool: "uv",
      before,
      runner,
      timeoutMs: 1000,
    });
    expect(calls[0]).toEqual(
      expect.arrayContaining([
        "uv",
        "compile",
        "--exclude-newer",
        "2026-12-20T23:30:00Z",
        "--no-config",
      ]),
    );
    expect(tree.nodes.map((n) => n.name)).toContain("markupsafe");
  });
});
