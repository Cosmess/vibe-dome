// Cria do zero os projetos que as pessoas pedem (Next.js, Vite, FastAPI e Django) com os
// comandos que um agente roda. Cada comando passa pelos hooks do plugin montado, como no
// Claude Code, e depois é executado de verdade; no fim, o projeto tem de funcionar.
//
// Usa rede e instala pacotes populares numa pasta temporária. Não roda no CI.
// Uso: pnpm build:plugin && node benchmark/scripts/projects.ts [projeto...]

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "plugins", "claude-code");
const TIMEOUT_MS = 10 * 60_000;

interface Step {
  command: string;
  /** Pasta, dentro da do projeto. */
  cwd?: string;
}
interface Project {
  /** O que o agente roda. */
  steps: Step[];
  /** Prova de que o projeto funciona. */
  proof: Step;
}

const PROJECTS: Record<string, Project> = {
  "next (npm)": {
    steps: [
      { command: "npx --yes create-next-app@latest app --yes" },
      { command: "npm install", cwd: "app" },
      { command: "npm install zod lucide-react", cwd: "app" },
    ],
    proof: { command: "npm run build", cwd: "app" },
  },
  "vite (npm)": {
    steps: [
      { command: "npm create vite@latest app -- --template react-ts --no-interactive" },
      { command: "npm install", cwd: "app" },
      { command: "npm install -D tailwindcss @tailwindcss/vite", cwd: "app" },
    ],
    proof: { command: "npm run build", cwd: "app" },
  },
  "fastapi (pip)": {
    steps: [
      { command: "python3 -m venv .venv" },
      { command: '.venv/bin/pip install "fastapi[standard]" sqlalchemy' },
    ],
    proof: { command: '.venv/bin/python -c "import fastapi, uvicorn, sqlalchemy"' },
  },
  "fastapi (uv)": {
    steps: [
      { command: "uv init app" },
      { command: 'uv add "fastapi[standard]" sqlalchemy', cwd: "app" },
      { command: "uv sync", cwd: "app" },
    ],
    proof: { command: 'uv run python -c "import fastapi, uvicorn, sqlalchemy"', cwd: "app" },
  },
  "django (pip)": {
    steps: [
      { command: "python3 -m venv .venv" },
      { command: ".venv/bin/pip install django djangorestframework pillow" },
      { command: ".venv/bin/django-admin startproject site1 ." },
    ],
    proof: { command: ".venv/bin/python manage.py check" },
  },
  "django (uv)": {
    steps: [
      { command: "uv init app" },
      { command: "uv add django djangorestframework pillow", cwd: "app" },
      { command: "uv run django-admin startproject site1 .", cwd: "app" },
    ],
    proof: { command: "uv run python manage.py check", cwd: "app" },
  },
};

function hook(script: string, args: string[], env: NodeJS.ProcessEnv, event: object) {
  const started = performance.now();
  const result = spawnSync(script, args, {
    input: JSON.stringify(event),
    encoding: "utf8",
    env,
    timeout: TIMEOUT_MS,
  });
  if (result.status !== 0) throw new Error(`hook saiu com ${result.status}: ${result.stderr}`);
  return { output: result.stdout, seconds: (performance.now() - started) / 1000 };
}

/** Versão recente demais: refaz o comando com a anterior, como a mensagem manda o agente fazer. */
function retry(command: string, reason: string): string | undefined {
  const asked = /pedindo a versão anterior: (.*)\. Resolva sozinho/.exec(reason)?.[1];
  if (asked === undefined) return undefined;
  let next = command;
  for (const [, name, version] of asked.matchAll(/`([^`]+)` ([\w.+-]+?)(?=,|$)/g)) {
    const spec = new RegExp(`(^|[\\s"'])(${name}(?:\\[[^\\]]*\\])?)(?=$|[\\s"'])`);
    next = next.replace(spec, `$1$2${/\b(?:pip|uv)\b/.test(command) ? "==" : "@"}${version}`);
  }
  return next === command ? undefined : next;
}

let failures = 0;
let retries = 0;
const chosen = process.argv.slice(2);
for (const [name, project] of Object.entries(PROJECTS)) {
  if (chosen.length > 0 && !chosen.some((c) => name.startsWith(c))) continue;
  const root = mkdtempSync(join(tmpdir(), "vibe-dome-projeto-"));
  // Só o vibe-dome vê esta HOME: cache vazio na primeira vez, sem mexer no da pessoa.
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(home);
  mkdirSync(work);
  const hookEnv = {
    ...process.env,
    HOME: home,
    CLAUDE_PLUGIN_ROOT: plugin,
    CLAUDE_ENV_FILE: join(home, "session"),
  };
  hook("node", [join(plugin, "scripts", "launcher.mjs"), "session-start"], hookEnv, {});
  const session = Object.fromEntries(
    [...readFileSync(join(home, "session"), "utf8").matchAll(/^export (\w+)=(.*)$/gm)].map((m) => [
      m[1],
      m[2],
    ]),
  );
  // As instalações usam as variáveis da sessão, como os comandos do Claude.
  const runEnv: NodeJS.ProcessEnv = { ...process.env, ...session, CI: "1" };
  delete runEnv.VIRTUAL_ENV;

  console.log(`\n## ${name}`);
  let blocked = false;
  for (const [index, step] of [...project.steps, project.proof].entries()) {
    const cwd = join(work, step.cwd ?? "");
    let { command } = step;
    const event = () => ({
      cwd,
      tool_name: "Bash",
      tool_use_id: `passo-${index}`,
      tool_input: { command },
    });
    const guard = () => hook("sh", [join(plugin, "scripts", "guard.sh")], hookEnv, event());
    const reasonOf = (output: string): string =>
      output && JSON.parse(output).hookSpecificOutput.permissionDecisionReason;
    let cold = guard();
    const rewritten = cold.output && retry(command, reasonOf(cold.output));
    if (rewritten) {
      retries++;
      console.log(`refaz ${cold.seconds.toFixed(1)} s        ${command}`);
      command = rewritten;
      cold = guard();
    }
    if (cold.output !== "") {
      failures++;
      blocked = true;
      console.log(`BLOQUEADO  ${command}\n${reasonOf(cold.output)}`);
      break;
    }
    const warm = guard();
    const run = spawnSync("sh", ["-c", command], {
      cwd,
      env: runEnv,
      encoding: "utf8",
      timeout: TIMEOUT_MS,
    });
    hook("sh", [join(plugin, "scripts", "after.sh")], hookEnv, event());
    const ok = run.status === 0;
    console.log(
      `${ok ? "ok   " : "FALHA"} ${cold.seconds.toFixed(1)} s frio, ${warm.seconds.toFixed(1)} s quente  ${command}`,
    );
    if (!ok) {
      failures++;
      blocked = true;
      console.log(`${run.stdout}${run.stderr}`.split("\n").slice(-25).join("\n"));
      break;
    }
  }
  if (!blocked) console.log("funciona");
  if (existsSync(root)) rmSync(root, { recursive: true, force: true });
}
console.log(`\n${failures} bloqueios ou falhas; ${retries} comandos refeitos pelo agente.`);
if (failures > 0) process.exitCode = 1;
