import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { Runner, TreeNode } from "@vibe-dome/core";
import { afterEach, describe, expect, it } from "vitest";
import { daysAgo, npmReplies, packument } from "../../../benchmark/src/scenarios.ts";
import { postToolUse } from "../src/claude-code/post-tool-use.ts";
import { sessionEnv, sessionStart } from "../src/claude-code/session-start.ts";
import { clean, cleanup, hook, project } from "./hook-helpers.ts";

afterEach(cleanup);

const NOW = new Date("2026-12-24T12:00:00Z");

describe("SessionStart", () => {
  it("escreve só atribuições simples, com o corte de 3 dias", () => {
    const lines = sessionEnv(project(), NOW);
    expect(lines).toEqual([
      "export npm_config_before=2026-12-21T12:00:00.000Z",
      "export PIP_ONLY_BINARY=:all:",
      "export PIP_UPLOADED_PRIOR_TO=2026-12-21T12:00:00.000Z",
      "export UV_NO_BUILD=1",
    ]);
    // O que mudaria o projeto da pessoa fica de fora (ADR-0020).
    expect(lines.join()).not.toMatch(/ignore_scripts|EXCLUDE_NEWER/i);
  });

  it("respeita o corte maior de quem já tem um", () => {
    const has = (npmrc: string) => sessionEnv(project({ ".npmrc": npmrc }), NOW).join();
    expect(has("min-release-age=7\n")).not.toContain("npm_config_before");
    expect(has("min-release-age=1\n")).toContain("npm_config_before");
  });

  it("na primeira sessão avisa; depois, silêncio; e não apaga o que já estava no arquivo", async () => {
    const home = project({ env: "export OUTRO=1\n" });
    const file = join(home, "env");
    const run = () => sessionStart({ home, env: { CLAUDE_ENV_FILE: file }, now: () => NOW });
    expect(JSON.parse(await run()).systemMessage).toContain("vibe-dome ativo");
    expect(await run()).toBe("");
    expect(readFileSync(file, "utf8")).toMatch(/^export OUTRO=1\nexport npm_config_before=/);
  });
});

const node = (name: string, version: string): TreeNode => ({
  ecosystem: "npm",
  name,
  version,
  source: "registry",
  path: [name],
  hasInstallScript: true,
});

/** npm falso: responde a versão e anota os `rebuild`. */
function npm(version: string, code = 0) {
  const calls: { args: string[]; cwd: string }[] = [];
  const runner: Runner = async (_command, args, { cwd }) => {
    if (args[0] === "--version") return { code: 0, stdout: `${version}\n`, stderr: "" };
    calls.push({ args, cwd });
    return { code, stdout: "", stderr: code === 0 ? "" : "npm error x" };
  };
  return { calls, runner };
}

/** Lockfile de um projeto com um pacote que tem script de instalação. */
function withScript(name: string, version: string) {
  const entry = {
    version,
    resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`,
    hasInstallScript: true,
  };
  const packages = { "": { dependencies: { [name]: "*" } }, [`node_modules/${name}`]: entry };
  const dir = project({
    "package.json": { dependencies: { [name]: "*" }, scripts: { prepare: "x" } },
    "package-lock.json": { lockfileVersion: 3, packages },
  });
  return {
    dir,
    /** O que o npm grava em node_modules no fim. */
    finish: () => {
      mkdirSync(join(dir, "node_modules"));
      writeFileSync(join(dir, "node_modules", ".package-lock.json"), JSON.stringify({ packages }));
    },
    replies: clean("npm", { [name]: version }),
  };
}

describe("scripts de instalação", () => {
  const post = (stateDir: string, runner: Runner) =>
    postToolUse(JSON.stringify({ hook_event_name: "PostToolUse" }), { stateDir, runner });

  it.each(["10.9.0", "11.21.3"])(
    "npm %s com script fora da lista: pede --ignore-scripts, e aí passa",
    async (version) => {
      const { dir, replies } = withScript("vd-com-script", "1.0.0");
      const { runner } = npm(version);
      const first = await hook("npm ci", dir, { runner, replies });
      expect(first.reason).toContain("vd-com-script@1.0.0");
      expect(first.reason).toContain("--ignore-scripts");
      expect(first.reason).toContain("não é preciso avisar a pessoa");
      const again = await hook("npm ci --ignore-scripts", dir, { runner, replies });
      expect(again.decision).toBe("allow");
    },
  );

  it("npm 12 já bloqueia os scripts: passa direto", async () => {
    const { dir, replies } = withScript("vd-com-script", "1.0.0");
    const r = await hook("npm ci", dir, { runner: npm("12.2.0").runner, replies });
    expect(r.decision).toBe("allow");
  });

  it("npm 10 com script da lista: roda na própria instalação, sem rebuild", async () => {
    const { dir, replies } = withScript("esbuild", "0.28.2");
    const home = project();
    const r = await hook("npm ci", dir, { runner: npm("10.9.0").runner, replies, home });
    expect(r.decision).toBe("allow");
    expect(existsSync(join(home, ".vibe-dome", "pending"))).toBe(false);
  });

  it("fsevents não atrapalha: o script dele não faz falta", async () => {
    const { dir, replies } = withScript("fsevents", "2.3.3");
    const r = await hook("npm ci", dir, { runner: npm("10.9.0").runner, replies });
    expect(r.decision).toBe("allow");
  });

  it("npm 12: o rebuild espera a instalação terminar e roda uma vez só", async () => {
    const { dir, replies, finish } = withScript("esbuild", "0.28.2");
    const home = project({ "x/y": "" });
    const stateDir = join(home, ".vibe-dome");
    const { runner, calls } = npm("12.2.0");
    await hook("npm ci", dir, { runner, replies, home });
    expect(readdirSync(join(stateDir, "pending"))).toHaveLength(1);

    // Em segundo plano, o PostToolUse chega antes de o npm terminar.
    expect(await post(stateDir, runner)).toBe("");
    expect(calls).toHaveLength(0);

    finish();
    expect(await post(stateDir, runner)).toContain("esbuild@0.28.2 já rodou");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.cwd).toBe(dir);
    expect(calls[0]?.args.slice(0, 2)).toEqual(["rebuild", "esbuild@0.28.2"]);
    await post(stateDir, runner);
    expect(calls).toHaveLength(1);

    // Já instalado: `npm install` de novo não gera outro rebuild.
    await hook("npm ci", dir, { runner, replies, home });
    expect(readdirSync(join(stateDir, "pending"))).toHaveLength(0);
  });

  it("falha no script e scripts pulados chegam ao agente; plano velho é descartado", async () => {
    const dir = project({
      "node_modules/.package-lock.json": {
        packages: {
          "node_modules/esbuild": { version: "0.28.2" },
          "node_modules/outro": { version: "1.0.0" },
        },
      },
    });
    const plan = [{ dir, run: ["esbuild@0.28.2"], skipped: ["outro@1.0.0"], own: ["prepare"] }];
    const state = project({ "pending/a.json": plan });
    const { runner, calls } = npm("12.2.0", 1);
    const future = new Date(Date.now() + 5000);
    utimesSync(join(dir, "node_modules/.package-lock.json"), future, future);
    const text = JSON.parse(await post(state, runner)).hookSpecificOutput.additionalContext;
    expect(text).toContain("esbuild@0.28.2 falhou");
    expect(text).toContain("outro@1.0.0 não rodou");
    expect(text).toContain("npm run prepare");

    const old = project({ "pending/a.json": plan });
    const past = new Date(Date.now() - 2 * 3_600_000);
    utimesSync(join(old, "pending/a.json"), past, past);
    expect(await post(old, runner)).toBe("");
    expect(calls).toHaveLength(1);
    expect(readdirSync(join(old, "pending"))).toEqual([]);
  });

  it("nome estranho no plano não vira argumento do npm", async () => {
    const packages = { "node_modules/--x": { version: "1.0.0" } };
    const dir = project({ "node_modules/.package-lock.json": { packages } });
    const state = project({
      "pending/a.json": [{ dir, run: ["--x@1.0.0 y"], skipped: [], own: [] }],
    });
    const { runner, calls } = npm("12.2.0");
    await post(state, runner);
    expect(calls).toHaveLength(0);
  });

  it("projeto lembrado mantém o plano de scripts", async () => {
    const dir = project({ "package.json": { dependencies: { axios: "^1" } } });
    const home = project();
    const { runner } = npm("10.9.0");
    // Pacote da árvore, popular o bastante para passar.
    const nodes = [node("core-js", "3.52.0")];
    const replies = [
      ...clean("npm", { "core-js": "3.52.0" }),
      ...npmReplies(
        "core-js",
        { status: 200, body: packument("core-js", { "3.52.0": daysAgo(90) }, daysAgo(900)) },
        1,
        {},
      ),
    ];
    for (let i = 0; i < 2; i++) {
      const r = await hook("npm install", dir, { runner, home, nodes, replies });
      expect(r.reason).toContain("core-js@3.52.0");
      expect(r.resolved).toBe(i === 0 ? 1 : 0);
    }
  });
});

describe("autorizar scripts é da pessoa", () => {
  it("allowScripts pelo npm pkg ou por edição é negado; manter o que já havia, não", async () => {
    const dir = project({ "package.json": { allowScripts: { a: true } } });
    const file = join(dir, "package.json");
    const other = join(project({ "package.json": {} }), "package.json");
    const content = '{"allowScripts":{"a":true}}';
    const edit = (input: Record<string, unknown>) => hook(input, dir, { tool: "Write" });
    expect((await hook("npm pkg set allowScripts.a=true", dir)).decision).toBe("deny");
    expect((await hook("npm pkg set type=module", dir)).decision).toBe("allow");
    expect((await edit({ file_path: other, content })).decision).toBe("deny");
    expect((await edit({ file_path: file, content })).decision).toBe("allow");
  });
});
