// SessionStart: proteções que valem só para os comandos desta sessão do Claude, sem
// tocar em ~/.npmrc nem pip.conf (ADR-0006 e ADR-0020). Na primeira sessão, confere que
// o bloqueio funciona e avisa a pessoa em uma linha.

import { appendFileSync, existsSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_LIMITS, Engine, MemoryCache } from "@vibe-dome/core";
import { t } from "../language.ts";
import { readText } from "../project/files.ts";
import { preToolUse } from "./pre-tool-use.ts";

export interface SessionDeps {
  env?: NodeJS.ProcessEnv;
  home?: string;
  now?: () => Date;
}

const DAY = 86_400_000;

/**
 * Linhas para o CLAUDE_ENV_FILE. Só atribuições simples: com qualquer outra coisa no
 * arquivo, a ferramenta PowerShell não recebe nenhuma.
 */
export function sessionEnv(home: string, now: Date): string[] {
  const days = DEFAULT_LIMITS.freshVersionMinAgeDays;
  const before = new Date(now.getTime() - days * DAY).toISOString();
  const lines = [
    "export PIP_ONLY_BINARY=:all:",
    // Data, e não `P3D`: é a forma mais antiga da opção. Pip sem ela ignora a variável.
    `export PIP_UPLOADED_PRIOR_TO=${before}`,
    "export UV_NO_BUILD=1",
  ];
  // Quem já usa um corte maior no npm fica com o dele: a variável passaria por cima.
  const own = /^\s*min-release-age\s*=\s*(\d+)/m.exec(readText(join(home, ".npmrc")) ?? "")?.[1];
  if (own === undefined || Number(own) < days) lines.unshift(`export npm_config_before=${before}`);
  return lines;
}

export async function sessionStart(deps: SessionDeps = {}): Promise<string> {
  const env = deps.env ?? process.env;
  const home = deps.home ?? homedir();
  if (env.CLAUDE_ENV_FILE) {
    const lines = sessionEnv(home, (deps.now ?? (() => new Date()))());
    appendFileSync(env.CLAUDE_ENV_FILE, `${lines.join("\n")}\n`);
  }

  const stateDir = join(home, ".vibe-dome");
  const welcomed = join(stateDir, "welcome");
  if (existsSync(welcomed)) {
    // A data é a prova, para o `doctor`, de que o Claude Code está chamando os hooks.
    const now = new Date();
    utimesSync(welcomed, now, now);
    return "";
  }
  if (!(await selfTest())) {
    return JSON.stringify({
      systemMessage: t(
        "vibe-dome: o teste de proteção falhou, e instalações podem não estar sendo verificadas. Reinstale o plugin.",
        "vibe-dome: the protection test failed, and installs may not be checked. Reinstall the plugin.",
      ),
    });
  }
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  writeFileSync(welcomed, "", { mode: 0o600 });
  return JSON.stringify({
    systemMessage: t(
      "🛡️ vibe-dome ativo: pacotes falsos ou maliciosos serão parados antes de instalar.",
      "🛡️ vibe-dome is on: fake or malicious packages will be stopped before they are installed.",
    ),
  });
}

/** Passa um nome falso conhecido pelo hook inteiro, sem rede: precisa ser bloqueado. */
async function selfTest(): Promise<boolean> {
  const output = await preToolUse(
    JSON.stringify({
      cwd: tmpdir(),
      tool_name: "Bash",
      tool_input: { command: "npm install -g axxios" },
    }),
    {
      engine: new Engine({ cache: new MemoryCache(), offline: true }),
      env: {},
      home: tmpdir(),
      stateDir: tmpdir(),
    },
  );
  return output.includes('"deny"') && output.includes("`axios`");
}
