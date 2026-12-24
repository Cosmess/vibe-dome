import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Runner } from "@vibe-dome/core";
import { setLanguage } from "@vibe-dome/hooks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run } from "../src/index.ts";

const PORTUGUESE = /[ãõçáéíóúâêô]|\b(?:não|que|para|uma?|pacote|comando|pessoa)\b/i;

let home: string;
beforeEach(() => {
  setLanguage("en");
  home = mkdtempSync(join(tmpdir(), "vibe-dome-cli-lang-"));
});
afterEach(() => {
  setLanguage("pt");
  rmSync(home, { recursive: true, force: true });
});

const missing: Runner = async () =>
  ({ code: 127, stdout: "", stderr: "", timedOut: false }) as never;

async function cli(argv: string[], answers?: string[]) {
  let text = "";
  const add = (line: string) => {
    text += `${line}\n`;
  };
  const code = await run(
    argv,
    {
      stdout: add,
      stderr: add,
      cwd: home,
      ...(answers
        ? {
            ask: async (question: string) => {
              add(question);
              return answers.shift() ?? "";
            },
          }
        : {}),
    },
    {
      home,
      env: {},
      runner: missing,
      nodeVersion: "20.0.0",
      fetch: async () => {
        throw new Error("offline");
      },
    },
  );
  return { code, text };
}

describe("CLI em inglês", () => {
  it.each<[string[], number, string]>([
    [["--help"], 0, "Usage:"],
    [["check"], 2, "give the ecosystem"],
    [["check", "npm"], 2, "at least one package"],
    [["check", "npm", "Bad Name"], 2, "could not understand the requested package"],
    [["check", "npm", "x", "--what"], 2, "unknown option"],
    [["check", "npm", "x", "--cwd"], 2, "needs a value"],
    [["scan", "x"], 2, "does not take packages"],
    [["scan"], 2, "in this folder"],
    [["what"], 2, "unknown command"],
    [["allow", "npm", "x"], 2, "opened by a person"],
    [["check", "npm", "@vibe-dome/canary", "--no-tree"], 1, "Install stopped:"],
    [["doctor"], 1, "Not protected"],
  ])("%j", async (argv, code, expected) => {
    const result = await cli(argv);
    expect(result.text).toContain(expected);
    expect(result.text).not.toMatch(PORTUGUESE);
    expect(result.code).toBe(code);
  });

  it("allow recusa e remove cancela em inglês", async () => {
    const allow = await cli(["allow", "npm", "@vibe-dome/canary"], []);
    expect(allow.text).toContain("always stays blocked");
    const cancelled = await cli(["remove"], ["remover"]);
    expect(cancelled.text).toContain('Type "remove" to confirm');
    expect(cancelled.text).toContain("nothing changed");
    const removed = await cli(["remove"], ["remove"]);
    expect(removed.text).toContain("deleted");
    for (const { text } of [allow, cancelled, removed]) expect(text).not.toMatch(PORTUGUESE);
  });
});
