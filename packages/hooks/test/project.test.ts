import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hasLocalBin, readNpmProject } from "../src/project/npm.ts";
import {
  type PythonDeps,
  readPythonProject,
  readRequirements,
  readScriptDeps,
  readUvProject,
} from "../src/project/python.ts";
import { checkNpmRegistry, checkPipIndex, checkUvIndex } from "../src/project/registries.ts";
import { Denied } from "../src/types.ts";
import { cleanup, project } from "./hook-helpers.ts";

afterEach(cleanup);

const names = (list: readonly { name: string; range?: string }[]) =>
  list.map((p) => `${p.name}${p.range ? `@${p.range}` : ""}`);

function denial(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof Denied) return error.denial.reason;
    throw error;
  }
  return "nenhuma";
}

describe("projeto npm", () => {
  it("junta as dependências da raiz e dos workspaces, sem as pastas locais", () => {
    const dir = project({
      "package.json": {
        workspaces: ["packages/*"],
        dependencies: { axios: "^1", local: "file:../x", ui: "workspace:*" },
        devDependencies: { vite: "7" },
      },
      "packages/a/package.json": { dependencies: { react: "^19" } },
      "packages/nota.txt": "",
    });
    const found = readNpmProject(join(dir, "packages", "a"));
    expect(found?.dir).toBe(dir);
    expect(names(found?.declared ?? [])).toEqual(["axios@^1", "vite@7", "react@^19"]);
  });

  it.each([1, 3])("lê os nomes do lockfile versão %i", (lockfileVersion) => {
    const lock =
      lockfileVersion === 1
        ? { lockfileVersion, dependencies: { axios: { version: "1.23.0" } } }
        : { lockfileVersion, packages: { "node_modules/axios": { version: "1.23.0" } } };
    const dir = project({ "package.json": {}, "package-lock.json": lock });
    const found = readNpmProject(dir);
    expect(names(found?.locked ?? [])).toEqual(["axios"]);
    expect(found?.locked[0]?.version).toBe("1.23.0");
    expect(found?.lockedNames.has("axios")).toBe(true);
  });

  it("sem package.json não há projeto; package.json quebrado nega", () => {
    expect(readNpmProject(project({ "node_modules/x/y.txt": "" }))).toBeUndefined();
    const broken = project({ "package.json": "{" });
    expect(denial(() => readNpmProject(broken))).toBe("spec");
  });

  it("acha o binário local subindo as pastas", () => {
    const dir = project({ "node_modules/.bin/tsc": "", "src/a.ts": "" });
    expect(hasLocalBin(join(dir, "src"), "tsc")).toBe(true);
    expect(hasLocalBin(dir, "outro")).toBe(false);
    expect(hasLocalBin(dir, "../tsc")).toBe(false);
    expect(hasLocalBin(null, "tsc")).toBe(false);
  });
});

describe("projeto Python", () => {
  const requirements = (files: Record<string, string>): PythonDeps => {
    const out: PythonDeps = { packages: [], constraints: [] };
    readRequirements(join(project(files), "requirements.txt"), out);
    return out;
  };

  it("lê requisitos, incluindo outros arquivos, uma vez só", () => {
    const out = requirements({
      "requirements.txt": `\uFEFF# base
requests>=2 # http
flask[async]==3.1 ; python_version > "3.8"
numpy==2.0 \\
    --hash=sha256:abc
-r extra.txt
-c limites.txt
--only-binary :all:
`,
      "extra.txt": "-r requirements.txt\ndjango\n",
      "limites.txt": "urllib3<3\n",
    });
    expect(names(out.packages)).toEqual(["requests@>=2", "flask@==3.1", "numpy@==2.0", "django"]);
    expect(names(out.constraints)).toEqual(["urllib3@<3"]);
  });

  it.each([
    ["--index-url https://pypi.org/simple", "private_registry"],
    ["--extra-index-url=https://x", "private_registry"],
    ["-f ./wheels", "private_registry"],
    ["--opcao-nova", "unknown_flag"],
    ["-r falta.txt", "spec"],
    ["-r https://x.dev/r.txt", "spec"],
    ["!!!", "spec"],
  ])("requirements com %j nega por %s", (line, reason) => {
    expect(denial(() => requirements({ "requirements.txt": line }))).toBe(reason);
  });

  it("pyproject: extras pedidos, build e dependências dinâmicas", () => {
    const dir = project({
      "pyproject.toml": `[build-system]
requires = ["hatchling"]
[project]
name = "Meu.App"
dynamic = ["dependencies"]
[project.optional-dependencies]
web = ["flask"]
todos = ["meu-app[web]"]
dev = ["pytest"]
[tool.setuptools.dynamic]
dependencies = { file = ["reqs.txt"] }
`,
      "reqs.txt": "requests\n",
    });
    const some: PythonDeps = { packages: [], constraints: [] };
    readPythonProject(dir, ["WEB"], some);
    expect(names(some.packages).sort()).toEqual(["flask", "hatchling", "requests"]);
    const all: PythonDeps = { packages: [], constraints: [] };
    readPythonProject(dir, null, all);
    expect(names(all.packages).sort()).toEqual(["flask", "hatchling", "pytest", "requests"]);
  });

  it("uv: workspace, origens trocadas e lockfile", () => {
    const dir = project({
      "pyproject.toml": `[project]
name = "raiz"
dependencies = ["lib-a", "zeta"]
[dependency-groups]
dev = ["ruff"]
[tool.uv.workspace]
members = ["libs/*"]
[tool.uv.sources]
lib_a = { workspace = true }
zeta = { git = "https://github.com/x/zeta" }
`,
      "libs/a/pyproject.toml": '[project]\nname = "lib-a"\ndependencies = ["httpx"]\n',
      "uv.lock": `version = 1

[[package]]
name = "httpx"
version = "0.28.1"
source = { registry = "https://pypi.org/simple" }
`,
    });
    const found = readUvProject(join(dir, "libs", "a"));
    expect(found?.dir).toBe(dir);
    expect(found?.declared.map((p) => `${p.name}:${p.source}`)).toEqual([
      "zeta:git",
      "ruff:registry",
      "httpx:registry",
    ]);
    expect(found?.locked.map((n) => n.name)).toEqual(["httpx"]);
    expect([...(found?.own ?? [])]).toEqual(["lib-a"]);
  });

  it("script PEP 723", () => {
    const dir = project({
      "a.py":
        '#!/usr/bin/env python\n# /// script\n# dependencies = [\n#   "rich",\n# ]\n# ///\nx = 1\n',
      "b.py": "print(1)\n",
      "c.py": '# /// script\n# dependencies = ["rich"]\n',
      "d.py": '# /// script\n# [[tool.uv.index]]\n# url = "https://x"\n# ///\n',
    });
    expect(names(readScriptDeps(join(dir, "a.py")) ?? [])).toEqual(["rich"]);
    expect(readScriptDeps(join(dir, "b.py"))).toBeUndefined();
    expect(denial(() => readScriptDeps(join(dir, "c.py")))).toBe("spec");
    expect(denial(() => readScriptDeps(join(dir, "d.py")))).toBe("private_registry");
  });
});

describe("registry privado", () => {
  const ctx = (home: string, env: NodeJS.ProcessEnv = {}) => ({
    env,
    home,
    platform: "linux" as const,
  });

  it("npm: registry geral nega; escopo só se a instalação usa", () => {
    const home = project();
    const scoped = project({ ".npmrc": "@Empresa:registry=https://npm.empresa.dev/\n" });
    const check = (dir: string, scopes: string[], env = {}) =>
      denial(() => checkNpmRegistry(dir, new Set(scopes), ctx(home, env)));
    expect(check(scoped, [])).toBe("nenhuma");
    expect(check(scoped, ["@empresa"])).toBe("private_registry");
    expect(check(project({ ".npmrc": "registry = https://x.dev" }), [])).toBe("private_registry");
    expect(check(project({ ".npmrc": "registry=https://registry.npmjs.org" }), [])).toBe("nenhuma");
    expect(check(project({ ".npmrc": "; registry=https://x.dev" }), [])).toBe("nenhuma");
    expect(check(home, [], { NPM_CONFIG_REGISTRY: "https://x.dev" })).toBe("private_registry");
    const user = project({ ".npmrc": "registry=https://x.dev" });
    expect(denial(() => checkNpmRegistry(null, new Set(), ctx(user)))).toBe("private_registry");
  });

  it("pip e uv", () => {
    const pip = project({
      ".config/pip/pip.conf": "[global]\nindex-url = https://pypi.org/simple\n",
    });
    expect(denial(() => checkPipIndex(null, ctx(pip)))).toBe("nenhuma");
    const extra = project({ ".pip/pip.conf": "[global]\nextra-index-url = https://x\n" });
    expect(denial(() => checkPipIndex(null, ctx(extra)))).toBe("private_registry");
    const home = project();
    expect(denial(() => checkPipIndex(null, ctx(home, { PIP_INDEX_URL: "https://x" })))).toBe(
      "private_registry",
    );
    const uv = project({ "uv.toml": '[[index]]\nurl = "https://x"\n' });
    expect(denial(() => checkUvIndex(uv, ctx(home)))).toBe("private_registry");
    const py = project({ "pyproject.toml": '[tool.uv.pip]\nindex-url = "https://x"\n' });
    expect(denial(() => checkUvIndex(py, ctx(home)))).toBe("private_registry");
    expect(denial(() => checkUvIndex(home, ctx(home)))).toBe("nenhuma");
  });
});
