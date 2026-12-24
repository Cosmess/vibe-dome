import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryCache, type Runner } from "@vibe-dome/core";
import { afterEach, describe, expect, it } from "vitest";
import { fakeFetch, type Reply } from "../../../benchmark/src/fake-fetch.ts";
import { NOW, SCENARIOS, syntheticBase } from "../../../benchmark/src/scenarios.ts";
import { parseArgs, UsageError } from "../src/args.ts";
import { type Deps, run } from "../src/main.ts";

const replies = new Map<string, Reply>([
  ...(SCENARIOS["synthetic-npm-malicious-third-level"]?.replies ?? []),
  ...(SCENARIOS["synthetic-npm-new-package"]?.replies ?? []),
]);

/** npm falso: devolve a árvore top → mid → evil no package-lock. */
const npmRunner: Runner = async (_command, _args, { cwd }) => {
  const lock = {
    lockfileVersion: 3,
    packages: {
      "": { name: "x", dependencies: { "vd-synthetic-top": "latest" } },
      "node_modules/vd-synthetic-top": {
        version: "1.5.0",
        resolved: "https://registry.npmjs.org/vd-synthetic-top/-/vd-synthetic-top-1.5.0.tgz",
        dependencies: { "vd-synthetic-mid": "^1" },
      },
      "node_modules/vd-synthetic-mid": {
        version: "1.5.0",
        resolved: "https://registry.npmjs.org/vd-synthetic-mid/-/vd-synthetic-mid-1.5.0.tgz",
        dependencies: { "vd-synthetic-evil": "^1" },
      },
      "node_modules/vd-synthetic-evil": {
        version: "1.5.0",
        resolved: "https://registry.npmjs.org/vd-synthetic-evil/-/vd-synthetic-evil-1.5.0.tgz",
      },
    },
  };
  await writeFile(join(cwd, "package-lock.json"), JSON.stringify(lock));
  return { code: 0, stdout: "", stderr: "" };
};

function deps(extra: Partial<Deps> = {}): Deps {
  return {
    fetch: fakeFetch(replies),
    runner: npmRunner,
    now: () => NOW,
    cache: new MemoryCache(),
    base: syntheticBase(),
    ...extra,
  };
}

async function cli(argv: string[], d: Deps = deps(), cwd = tmpdir()) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(argv, { stdout: (t) => out.push(t), stderr: (t) => err.push(t), cwd }, d);
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("vibe-dome check", () => {
  it("malware no terceiro nível: sai com 1 e mostra o caminho", async () => {
    const r = await cli(["check", "npm", "vd-synthetic-top"]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("Parei a instalação:");
    expect(r.out).toContain("`vd-synthetic-evil@1.5.0` está marcado como malware (MAL-2026-90001)");
    expect(r.out).toContain("Entrou como dependência de `vd-synthetic-top` → `vd-synthetic-mid`.");
  });

  it("imitação sem rede, com sugestão", async () => {
    const r = await cli(["check", "npm", "axxios", "--offline"]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("`axxios` parece uma imitação de `axios`.");
    expect(r.out).toContain("Você quis dizer `axios`?");
  });

  it("popular sem rede passa", async () => {
    const r = await cli(["check", "npm", "axios", "--offline"]);
    expect(r).toMatchObject({ code: 0 });
    expect(r.out).toContain("Liberado: 1 pacote verificado.");
    expect(r.out).toContain("Sem rede");
  });

  it("--json imprime o resultado do core", async () => {
    const r = await cli(["check", "npm", "vd-synthetic-brand-new", "--json", "--no-tree"]);
    const result = JSON.parse(r.out);
    expect(r.code).toBe(1);
    expect(result).toMatchObject({ decision: "deny", checked: 1, offline: false });
    expect(result.findings[0].code).toBe("NEW_PACKAGE");
  });

  it("origem git é negada sem rede nem árvore", async () => {
    const r = await cli(
      ["check", "npm", "github:someone/some-repo"],
      deps({ fetch: fakeFetch(new Map()) }),
    );
    expect(r.code).toBe(1);
    expect(r.out).toContain("vem de um repositório git");
  });

  it("falha na árvore vira bloqueio, não erro", async () => {
    const failing: Runner = async () => ({ code: 1, stdout: "", stderr: "npm error code E404" });
    const extra = new Map([
      ...replies,
      ...(SCENARIOS["synthetic-npm-fresh-transitive-cutoff"]?.replies ?? []),
    ]);
    const r = await cli(
      ["check", "npm", "vd-synthetic-popular-app"],
      deps({ runner: failing, fetch: fakeFetch(extra) }),
    );
    expect(r.code).toBe(1);
    expect(r.out).toContain("não deu para calcular as dependências");
    expect(r.out).toContain("E404");
  });

  it.each([
    [["check"], "informe o ecossistema"],
    [["check", "npm"], "pelo menos um pacote"],
    [["check", "cargo", "x"], "informe o ecossistema"],
    [["check", "npm", "Nome Inválido"], "não entendi o pacote"],
    [["voar"], "comando desconhecido"],
    [["check", "npm", "x", "--nada"], "opção desconhecida"],
  ])("erro de uso %j sai com 2", async (argv, message) => {
    const r = await cli(argv);
    expect(r.code).toBe(2);
    expect(r.err).toContain(message);
  });

  it("--help sai com 0; sem comando, 2", async () => {
    expect((await cli(["--help"])).code).toBe(0);
    expect((await cli([])).code).toBe(2);
  });
});

describe("vibe-dome scan", () => {
  async function project(files: Record<string, string>): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "vibe-dome-scan-"));
    dirs.push(dir);
    for (const [name, content] of Object.entries(files)) await writeFile(join(dir, name), content);
    return dir;
  }

  it("malware no lockfile: sai com 1", async () => {
    const lock = {
      lockfileVersion: 3,
      packages: {
        "": { name: "app" },
        "node_modules/vd-synthetic-evil": {
          version: "1.5.0",
          resolved: "https://registry.npmjs.org/vd-synthetic-evil/-/vd-synthetic-evil-1.5.0.tgz",
        },
      },
    };
    const dir = await project({ "package-lock.json": JSON.stringify(lock) });
    const r = await cli(["scan"], deps(), dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("package-lock.json: 1 pacote.");
    expect(r.out).toContain("está marcado como malware");
  });

  it("projeto limpo sem rede: sai com 0", async () => {
    const dir = await project({ "requirements.txt": "requests==2.34.2\n" });
    const r = await cli(["scan", "--offline", "--json"], deps(), dir);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)[0]).toMatchObject({
      file: "requirements.txt",
      checked: 1,
      offline: true,
    });
  });

  it("sem lockfile: erro de uso", async () => {
    const dir = await project({});
    const r = await cli(["scan"], deps(), dir);
    expect(r.code).toBe(2);
    expect(r.err).toContain("nenhum package-lock.json");
  });
});

describe("argumentos", () => {
  it("lê opções com valor nas duas formas", () => {
    expect(parseArgs(["check", "pypi", "x", "--tool=uv", "--cwd", "/p"])).toMatchObject({
      command: "check",
      positionals: ["pypi", "x"],
      tool: "uv",
      cwd: "/p",
    });
  });

  it("recusa valor faltando ou inesperado", () => {
    expect(() => parseArgs(["check", "--cwd"])).toThrow(UsageError);
    expect(() => parseArgs(["check", "--json=1"])).toThrow(UsageError);
    expect(() => parseArgs(["check", "--tool", "poetry"])).toThrow(UsageError);
  });
});
