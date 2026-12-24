import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryCache, type Runner } from "@vibe-dome/core";
import { readExceptions } from "@vibe-dome/hooks";
import { afterEach, describe, expect, it } from "vitest";
import { fakeFetch, OSV_QUERY, type Reply } from "../../../benchmark/src/fake-fetch.ts";
import { daysAgo, NOW, SCENARIOS, syntheticBase } from "../../../benchmark/src/scenarios.ts";
import { terminalAsk } from "../src/human.ts";
import { type Deps, run } from "../src/main.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function folder(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "vibe-dome-cli-"));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

const BRAND_NEW = "vd-synthetic-brand-new";
const replies = SCENARIOS["synthetic-npm-new-package"]?.replies ?? [];

/** Roda a CLI respondendo às perguntas com `answers`; null: sem pessoa no terminal. */
async function cli(argv: string[], answers: string[] | null, deps: Deps = {}, cwd = tmpdir()) {
  const out: string[] = [];
  const questions: string[] = [];
  const io = {
    stdout: (t: string) => out.push(t),
    stderr: (t: string) => out.push(t),
    cwd,
    ...(answers === null
      ? {}
      : {
          ask: async (question: string) => {
            questions.push(question);
            return answers[questions.length - 1] ?? "";
          },
        }),
  };
  const code = await run(argv, io, {
    fetch: fakeFetch(new Map(replies)),
    now: () => NOW,
    cache: new MemoryCache(),
    base: syntheticBase(),
    env: { ...process.env, CLAUDE_CONFIG_DIR: undefined },
    platform: "linux",
    nodeVersion: "22.12.0",
    ...deps,
  });
  return { code, out: out.join("\n"), questions };
}

describe("vibe-dome allow", () => {
  const argv = ["allow", "npm", BRAND_NEW];

  it("sem terminal interativo, recusa antes de consultar qualquer coisa", async () => {
    const home = folder();
    const r = await cli(argv, null, { home });
    expect(r.code).toBe(2);
    expect(r.out).toContain("só roda no terminal");
    expect(existsSync(join(home, ".vibe-dome"))).toBe(false);
  });

  it("mostra o bloqueio, pede motivo e confirmação, e o check passa a liberar", async () => {
    const home = folder();
    const check = ["check", "npm", BRAND_NEW, "--no-tree"];
    expect((await cli(check, null, { home })).code).toBe(1);
    const r = await cli(argv, ["é do\u001b meu time", BRAND_NEW], { home });
    expect(r.code).toBe(0);
    expect(r.out).toContain("quase ninguém usa");
    expect(r.out).toContain("0.1.0");
    expect(readExceptions(join(home, ".vibe-dome"))).toEqual([
      {
        ecosystem: "npm",
        name: BRAND_NEW,
        version: "0.1.0",
        reason: "é do  meu time",
        createdAt: NOW.toISOString(),
      },
    ]);
    expect((await cli(check, null, { home })).code).toBe(0);
    expect((await cli(argv, [], { home })).out).toContain("quase ninguém usa");
  });

  it.each([[["", BRAND_NEW]], [["motivo", "outro"]], [["motivo", ""]]])(
    "sem motivo ou confirmação, nada muda: %j",
    async (answers) => {
      const home = folder();
      const r = await cli(argv, answers, { home });
      expect(r.code).toBe(1);
      expect(r.out).toContain("nada mudou");
      expect(readExceptions(join(home, ".vibe-dome"))).toEqual([]);
    },
  );

  it("malware, pacote de teste e pacote sem verificação não têm exceção", async () => {
    const infected: [string, Reply][] = replies.map(([key, reply]) => [
      key,
      key.includes(OSV_QUERY)
        ? { status: 200, body: { vulns: [{ id: "MAL-2026-90009", modified: daysAgo(1) }] } }
        : reply,
    ]);
    const malware = await cli(argv, ["x", BRAND_NEW], { fetch: fakeFetch(new Map(infected)) });
    expect([malware.code, malware.questions]).toEqual([1, []]);
    expect(malware.out).toContain("Malware conhecido não pode ser liberado");
    const canary = await cli(["allow", "npm", "@vibe-dome/canary"], ["x"]);
    expect([canary.code, canary.questions]).toEqual([1, []]);
    const offline = await cli([...argv, "--offline"], ["x", BRAND_NEW]);
    expect([offline.code, offline.questions]).toEqual([1, []]);
  });
});

describe("terminalAsk", () => {
  const tty = { isTTY: true } as never;
  it("exige TTY nos dois lados e recusa dentro do Claude Code", () => {
    expect(terminalAsk(tty, tty, undefined)).toBeTypeOf("function");
    expect(terminalAsk(tty, tty, "1")).toBeUndefined();
    expect(terminalAsk({ isTTY: false } as never, tty, undefined)).toBeUndefined();
    expect(terminalAsk(tty, {} as never, undefined)).toBeUndefined();
  });
});

const DENY = (reason: string) =>
  `process.stdout.write(JSON.stringify({hookSpecificOutput:{permissionDecision:"deny",permissionDecisionReason:${JSON.stringify(reason)}}}))`;
/** Plugin falso, com o hook respondendo por este código. */
function plugin(code: string): string {
  return folder({
    "scripts/launcher.mjs": code,
    "scripts/guard.sh": `exec node "$(dirname "$0")/launcher.mjs"\n`,
  });
}

/** Claude Code falso; anota o que foi pedido. */
function claudeCode(plugins: object[] | null, version = "2.1.326") {
  const calls: string[][] = [];
  const runner: Runner = async (command, args) => {
    if (command !== "claude") return { code: 1, stdout: "", stderr: "" };
    calls.push(args);
    if (args[0] === "--version") return { code: 0, stdout: `${version} (Claude Code)`, stderr: "" };
    if (args[1] === "list" && plugins === null) return { code: 1, stdout: "", stderr: "x" };
    return { code: 0, stdout: JSON.stringify(plugins), stderr: "" };
  };
  return { calls, runner };
}

const installed = (installPath: string, extra: object = {}) => ({
  id: "vibe-dome@vibe-dome",
  scope: "user",
  enabled: true,
  installPath,
  ...extra,
});
const platform = process.platform;

describe("vibe-dome doctor", () => {
  const blocks = () => plugin(DENY("parou `@vibe-dome/canary`"));
  const used = () => folder({ ".vibe-dome/welcome": "" });

  it("diz Protegido depois de ver o bloqueio e uma sessão", async () => {
    const { runner } = claudeCode([installed(blocks())]);
    const r = await cli(["doctor"], null, { home: used(), runner, platform });
    expect(r.out).toContain("✓ o hook bloqueou o pacote de teste");
    expect(r.out).toMatch(/\nProtegido\./);
    expect(r.code).toBe(0);
  });

  it.each<[string, () => Partial<Deps>, string]>([
    [
      "sem plugin",
      () => ({ home: used(), runner: claudeCode([]).runner }),
      "plugin vibe-dome não instalado",
    ],
    [
      "sem Claude Code",
      () => ({ home: used(), runner: async () => ({ code: 1, stdout: "", stderr: "" }) }),
      "Claude Code não encontrado",
    ],
    [
      "Claude Code antigo",
      () => ({ home: used(), runner: claudeCode([installed(blocks())], "2.1.294").runner }),
      "claude update",
    ],
    [
      "Node antigo",
      () => ({
        home: used(),
        nodeVersion: "20.19.0",
        runner: claudeCode([installed(blocks())]).runner,
      }),
      "atualize para o 22.12",
    ],
    [
      "plugin desligado",
      () => ({
        home: used(),
        runner: claudeCode([installed(blocks(), { enabled: false })]).runner,
      }),
      "plugin desligado",
    ],
    [
      "hook que não responde",
      () => ({ home: used(), runner: claudeCode([installed(plugin(""))]).runner }),
      "não bloqueou o pacote de teste: sem resposta",
    ],
    [
      "hook que nega por outro motivo",
      () => ({
        home: used(),
        runner: claudeCode([installed(plugin(DENY("precisa do Node")))]).runner,
      }),
      "não bloqueou o pacote de teste: precisa do Node",
    ],
    [
      "hooks desligados na configuração",
      () => ({
        home: folder({
          ".vibe-dome/welcome": "",
          ".claude/settings.json": '{"disableAllHooks":true}',
        }),
        runner: claudeCode([installed(blocks())]).runner,
      }),
      "hooks desligados em",
    ],
    [
      "nenhuma sessão ainda",
      () => ({ home: folder(), runner: claudeCode([installed(blocks())]).runner }),
      "abra o Claude Code uma vez",
    ],
  ])("não diz Protegido: %s", async (_name, deps, text) => {
    const r = await cli(["doctor"], null, { platform, ...deps() });
    expect(r.out).toContain(text);
    expect(r.out).toContain("Não protegido");
    expect(r.code).toBe(1);
  });
});

describe("vibe-dome remove", () => {
  const home = () => folder({ ".vibe-dome/exceptions.json": "[]" });

  it("só no terminal e só com a confirmação", async () => {
    const dir = home();
    const { runner, calls } = claudeCode([installed("/x")]);
    expect((await cli(["remove"], null, { home: dir, runner })).code).toBe(2);
    expect((await cli(["remove"], ["sim"], { home: dir, runner })).code).toBe(1);
    expect(existsSync(join(dir, ".vibe-dome"))).toBe(true);
    expect(calls.some((c) => c.includes("uninstall"))).toBe(false);
  });

  it("tira o plugin e apaga a pasta", async () => {
    const dir = home();
    const { runner, calls } = claudeCode([installed("/x"), { id: "outro@y", installPath: "/y" }]);
    const r = await cli(["remove"], ["remover"], { home: dir, runner });
    expect(r.code).toBe(0);
    expect(calls.at(-1)).toEqual(["plugin", "uninstall", "vibe-dome@vibe-dome", "--scope", "user"]);
    expect(existsSync(join(dir, ".vibe-dome"))).toBe(false);
  });

  it("avisa quando o plugin continua instalado", async () => {
    const r = await cli(["remove"], ["remover"], { home: home(), runner: claudeCode(null).runner });
    expect(r.code).toBe(1);
    expect(r.out).toContain("O plugin ainda está instalado");
  });
});
