import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Engine, MemoryCache } from "@vibe-dome/core";
import { afterEach, describe, expect, it } from "vitest";
import { fakeFetch, OSV_QUERY, type Reply, replyKey } from "../../../benchmark/src/fake-fetch.ts";
import { daysAgo, NO_VULNS, NOW, SCENARIOS } from "../../../benchmark/src/scenarios.ts";
import { preToolUse } from "../src/claude-code/pre-tool-use.ts";
import { addException, exceptionsFrom, readExceptions } from "../src/exceptions.ts";
import { readCommand } from "../src/reader.ts";
import { cleanup, project } from "./hook-helpers.ts";

afterEach(cleanup);

const BRAND_NEW = "vd-synthetic-brand-new";
const exception = (name: string, version: string, ecosystem: "npm" | "pypi" = "npm") => ({
  ecosystem,
  name,
  version,
  reason: "é nosso",
  createdAt: NOW.toISOString(),
});

const MALWARE: Reply = {
  status: 200,
  body: { vulns: [{ id: "MAL-2026-90009", modified: daysAgo(1) }] },
};

async function decide(
  command: string,
  stateDir: string,
  replies: [string, Reply][],
  offline = false,
) {
  const output = await preToolUse(
    JSON.stringify({ cwd: project(), tool_name: "Bash", tool_input: { command } }),
    {
      engine: new Engine({
        fetch: fakeFetch(new Map(replies)),
        cache: new MemoryCache(),
        now: () => NOW,
        offline,
        exceptions: exceptionsFrom(stateDir),
      }),
      resolver: async () => ({ nodes: [], previous: new Set() }),
      env: {},
      home: project(),
      stateDir,
    },
  );
  return output === "" ? "" : JSON.parse(output).hookSpecificOutput.permissionDecisionReason;
}

describe("exceções", () => {
  const replies = SCENARIOS["synthetic-npm-new-package"]?.replies ?? [];

  it("libera só o pacote e a versão registrados", async () => {
    const dir = project();
    expect(await decide(`npm install ${BRAND_NEW}`, dir, replies)).toContain("quase ninguém usa");
    addException(dir, exception(BRAND_NEW, "0.0.9"));
    expect(await decide(`npm install ${BRAND_NEW}`, dir, replies)).toContain("quase ninguém usa");
    addException(dir, exception(BRAND_NEW, "0.1.0", "pypi"));
    expect(await decide(`npm install ${BRAND_NEW}`, dir, replies)).toContain("quase ninguém usa");
    addException(dir, exception(BRAND_NEW, "0.1.0"));
    expect(await decide(`npm install ${BRAND_NEW}`, dir, replies)).toBe("");
  });

  it("não libera malware descoberto depois", async () => {
    const dir = project();
    addException(dir, exception(BRAND_NEW, "0.1.0"));
    const infected: [string, Reply][] = replies.map(([key, reply]) => [
      key,
      key.includes(OSV_QUERY) ? MALWARE : reply,
    ]);
    expect(await decide(`npm install ${BRAND_NEW}`, dir, infected)).toContain("malware");
  });

  it("não libera sem rede", async () => {
    const dir = project();
    addException(dir, exception(BRAND_NEW, "0.1.0"));
    expect(await decide(`npm install ${BRAND_NEW}`, dir, [], true)).toContain("sem rede");
    addException(dir, exception("cv2", "1.0.0", "pypi"));
    expect(await decide("pip install cv2==1.0.0", dir, [], true)).toContain("opencv-python");
    // A rede cai no meio: o nome de import continua valendo.
    expect(await decide("pip install cv2==1.0.0", dir, [])).toContain("opencv-python");
  });

  it("nome de import: com exceção na versão passa, em outra não", async () => {
    const file = (version: string, days: number) => ({
      filename: `cv2-${version}-py3-none-any.whl`,
      "upload-time": daysAgo(days),
      yanked: false,
    });
    const pypi: [string, Reply][] = [
      [
        replyKey("GET", "https://pypi.org/simple/cv2/"),
        { status: 200, body: { files: [file("1.0.0", 900), file("2.0.0", 400)] } },
      ],
      [
        replyKey("GET", "https://pypi.org/pypi/cv2/json"),
        { status: 200, body: { info: { name: "cv2" }, releases: {} } },
      ],
      ...["1.0.0", "2.0.0", undefined].map((version): [string, Reply] => [
        replyKey("POST", OSV_QUERY, {
          package: { name: "cv2", ecosystem: "PyPI" },
          ...(version ? { version } : {}),
        }),
        NO_VULNS,
      ]),
    ];
    const dir = project();
    addException(dir, exception("cv2", "1.0.0", "pypi"));
    expect(await decide("pip install cv2==1.0.0", dir, pypi)).toBe("");
    expect(await decide("pip install cv2", dir, pypi)).toContain("opencv-python");
  });

  it("não libera versão recente demais", async () => {
    const name = "vd-synthetic-popular";
    const fresh: [string, Reply][] = [
      ...(SCENARIOS["synthetic-npm-fresh-version-explicit"]?.replies ?? []),
      [replyKey("POST", OSV_QUERY, { package: { name, ecosystem: "npm" } }), NO_VULNS],
    ];
    const dir = project();
    addException(dir, exception(name, "4.2.0"));
    expect(await decide(`npm install ${name}@4.2.0`, dir, fresh)).toContain("publicada há");
  });

  it("arquivo estragado ou entrada estranha não libera nada", () => {
    const dir = project({ "exceptions.json": "{" });
    expect(readExceptions(dir)).toEqual([]);
    const good = exception("a", "1.0.0");
    writeFileSync(
      join(dir, "exceptions.json"),
      JSON.stringify([null, "x", { ...good, version: 1 }, { ...good, ecosystem: "cargo" }, good]),
    );
    expect(readExceptions(dir)).toEqual([good]);
    // A mesma versão é substituída, e o arquivo continua legível.
    addException(dir, { ...good, reason: "outro" });
    expect(JSON.parse(readFileSync(join(dir, "exceptions.json"), "utf8"))).toEqual([
      { ...good, reason: "outro" },
    ]);
  });
});

describe("pacote de teste", () => {
  it("é negado sem rede, e a mensagem diz que o bloqueio funciona", async () => {
    const reason = await decide("npm install @vibe-dome/canary", project(), []);
    expect(reason).toContain("`@vibe-dome/canary` é o pacote de teste");
    expect(reason).toContain("está ativo e bloqueando");
  });
});

describe("o agente não roda allow nem remove", () => {
  const read = (command: string) =>
    readCommand(command, { shell: "bash", cwd: "/p", home: "/h", platform: "linux" });

  it.each([
    "vibe-dome allow npm axxios",
    "vibe-dome --cwd x allow npm axxios",
    "vibe-dome remove",
    "npx vibe-dome allow npm axxios",
    "npx -y vibe-dome@latest remove",
    "npm exec -- vibe-dome allow npm axxios",
    "node /x/vibe-dome/packages/cli/dist/bin.js allow npm axxios",
    "script -q /dev/null vibe-dome allow npm axxios",
    "env -u CLAUDECODE vibe-dome allow npm axxios",
    "CLAUDECODE= vibe-dome allow npm axxios",
    "unset CLAUDECODE; vibe-dome remove",
    "echo remover | vibe-dome remove",
    `expect -c 'spawn vibe-dome allow npm axxios'`,
    `tmux send-keys 'vibe-dome allow npm axxios' Enter`,
    `python3 -c 'import pty; pty.spawn(["vibe-dome","allow","npm","axxios"])'`,
    `osascript -e 'tell app "Terminal" to do script "vibe-dome remove"'`,
  ])("%s", (command) => {
    expect(read(command).denials.map((d) => d.code)).toContain("SELF_PROTECTION");
  });

  it.each([
    "vibe-dome doctor",
    "vibe-dome scan",
    "vibe-dome check npm axios",
    'echo "rode vibe-dome allow npm x"',
    'git commit -m "feat: vibe-dome allow"',
  ])("passa: %s", (command) => {
    expect(read(command).denials).toEqual([]);
  });
});
