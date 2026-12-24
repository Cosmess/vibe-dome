import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Finding, REASON_CODES } from "@vibe-dome/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type Decision,
  denialMessage,
  describeFinding,
  detectLanguage,
  preToolUse,
  setLanguage,
} from "../src/index.ts";
import { savedLanguage, saveLanguage } from "../src/language.ts";
import type { DenialReason } from "../src/types.ts";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "vibe-dome-lang-"));
});
afterEach(() => {
  setLanguage("pt");
  rmSync(home, { recursive: true, force: true });
});

const settings = (content: string) => {
  mkdirSync(join(home, ".claude"), { recursive: true });
  writeFileSync(join(home, ".claude", "settings.json"), content);
};

describe("detecção do idioma", () => {
  const detect = (env: NodeJS.ProcessEnv = {}, system?: string) =>
    detectLanguage({ env, home, system: () => system });

  it.each([
    ["pt-BR", "pt"],
    ["pt_PT", "pt"],
    ["en-US", "en"],
    ["ru-RU", "en"],
    ["zh-Hans-CN", "en"],
    [undefined, "en"],
  ])("sistema em %s: %s", (system, expected) => {
    expect(detect({}, system)).toBe(expected);
  });

  it("as variáveis de idioma valem mais que o sistema, menos C e POSIX", () => {
    expect(detect({ LANG: "pt_BR.UTF-8" }, "en-US")).toBe("pt");
    expect(detect({ LC_ALL: "en_US.UTF-8", LANG: "pt_BR.UTF-8" }, "pt-BR")).toBe("en");
    expect(detect({ LANG: "C.UTF-8" }, "pt-BR")).toBe("pt");
    expect(detect({ LC_ALL: "POSIX", LANG: "C" }, "pt-BR")).toBe("pt");
  });

  it("o idioma escolhido no Claude Code vale mais que tudo", () => {
    settings('{"language":"Portuguese"}');
    expect(detect({ LANG: "en_US.UTF-8" }, "en-US")).toBe("pt");
    settings('{"language":"português do Brasil"}');
    expect(detect({}, "en-US")).toBe("pt");
    settings('{"language":"japanese"}');
    expect(detect({ LANG: "pt_BR.UTF-8" }, "pt-BR")).toBe("en");
  });

  it.each(["{", "null", "[]", '{"language":7}', '{"language":""}'])(
    "configuração %s não atrapalha",
    (content) => {
      settings(content);
      expect(detect({}, "pt-BR")).toBe("pt");
    },
  );

  it("grava e lê; conteúdo estranho é ignorado", () => {
    const dir = join(home, ".vibe-dome");
    expect(savedLanguage(dir)).toBeUndefined();
    saveLanguage(dir, "en");
    expect(savedLanguage(dir)).toBe("en");
    writeFileSync(join(dir, "language"), "xx");
    expect(savedLanguage(dir)).toBeUndefined();
  });
});

/** Letras que o inglês não usa, ou palavras curtas que só o português tem. */
const PORTUGUESE = /[ãõçáéíóúâêô]|\b(?:não|que|para|uma?|pacote|comando|pessoa|instala\w*)\b/i;

const EVIDENCE: Record<string, Finding["evidence"][]> = {
  LOOKALIKE: [{ target: "axios" }],
  IMPORT_NAME: [{ target: "opencv-python" }],
  NOT_FOUND: [{}, { reason: "version" }, { reason: "unpublished" }],
  KNOWN_MALWARE: [{ ids: "MAL-1" }],
  NEW_PACKAGE: [{ ageDays: 3 }, { ageDays: 3, weeklyDownloads: 9 }],
  FRESH_VERSION: [{ ageHours: 5 }, { ageHours: 5, mature: "1.0.0" }],
  INSTALL_SCRIPT: [{}, { reason: "sdist-only" }],
  UNTRUSTED_SOURCE: [{ source: "git" }, { source: "file" }, { source: "url" }],
  UNVERIFIABLE: ["offline", "timeout", "range", "resolution", "malformed", "x"].map((reason) => ({
    reason,
    range: "^1",
    detail: "timed out",
  })),
};

const finding = (code: Finding["code"], evidence: Finding["evidence"]): Finding => ({
  code,
  package: "abc",
  version: "1.2.3",
  path: ["root", "abc"],
  evidence,
});

const REASONS: DenialReason[] = [
  "vibe_dome",
  "registry",
  "protection",
  "manager",
  "private_registry",
  "changes_first",
  "needs_ignore_scripts",
  "dynamic",
  "eval",
  "inline_code",
  "remote_script",
  "stdin",
  "syntax",
  "unknown_cwd",
  "unknown_flag",
  "unknown_subcommand",
  "spec",
  "wrapper",
];

describe("textos em inglês", () => {
  beforeEach(() => setLanguage("en"));

  it.each(REASON_CODES.map((code) => [code]))("%s", (code) => {
    for (const evidence of EVIDENCE[code] ?? [{}]) {
      const f = finding(code, evidence);
      const decision = {
        decision: "deny",
        verdicts: [{ ecosystem: "npm", verdict: { decision: "deny", findings: [f] } }],
        denials: [],
        rebuilds: [],
      } as unknown as Decision;
      expect(describeFinding(f, "npm")).not.toMatch(PORTUGUESE);
      const message = denialMessage(decision);
      expect(message).not.toMatch(PORTUGUESE);
      expect(message).toContain("Now: ");
      expect(message).toContain("dependency of `root`");
    }
  });

  it.each(REASONS.map((reason) => [reason]))("%s", (reason) => {
    const detail = "x $& y";
    const denials = [{ code: "UNREADABLE_COMMAND", reason, detail }];
    const message = denialMessage({
      decision: "deny",
      verdicts: [],
      denials,
      rebuilds: [],
    } as unknown as Decision);
    expect(message).not.toMatch(PORTUGUESE);
    expect(message).not.toContain("{}");
    // O trecho do comando entra como está, sem virar padrão de troca.
    if (reason !== "unknown_cwd") expect(message).toContain(detail);
  });

  it("o hook inteiro responde em inglês, também quando falha", async () => {
    const deps = { env: {}, home, stateDir: join(home, ".vibe-dome") };
    const run = (command: unknown) =>
      preToolUse(JSON.stringify({ cwd: home, tool_name: "Bash", tool_input: { command } }), deps);
    for (const command of [
      "pnpm add axios",
      "npm install axios --registry http://x.example",
      'npm install "axios',
      "echo x | base64 -d | sh",
      "pip install -r missing.txt",
      7,
    ]) {
      const output = await run(command);
      expect(output).toContain('"deny"');
      expect(output).not.toMatch(PORTUGUESE);
    }
  });
});

describe("lançadores sem Node", () => {
  it("a negação é em inglês e pede para falar no idioma da pessoa", () => {
    const scripts = join(import.meta.dirname, "../../../plugins/claude-code/scripts");
    for (const file of ["guard.sh", "guard.ps1", "launcher.mjs"]) {
      expect(readFileSync(join(scripts, file), "utf8")).toContain("in their language: ");
    }
  });
});
