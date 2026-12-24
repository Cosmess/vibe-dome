// O que o Claude Code instalado diz sobre si: versão e plugins. Só leitura, menos `uninstall`.

import type { Runner, RunResult } from "@vibe-dome/core";

export interface InstalledPlugin {
  id: string;
  scope: string;
  enabled: boolean;
  installPath: string;
}

export interface ClaudeOptions {
  runner: Runner;
  cwd: string;
  platform: NodeJS.Platform;
}

const TIMEOUT_MS = 30_000;

export async function claude(args: string[], options: ClaudeOptions): Promise<RunResult> {
  const { runner, cwd, platform } = options;
  const direct = await runner("claude", args, { cwd, timeoutMs: TIMEOUT_MS });
  if (direct.code === 0 || platform !== "win32") return direct;
  // Instalado pelo npm, no Windows o `claude` é um .cmd, que só o cmd executa.
  return runner("cmd.exe", ["/d", "/c", "claude", ...args], {
    cwd,
    timeoutMs: TIMEOUT_MS,
    env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" },
  });
}

/** As instalações do vibe-dome; null quando o Claude Code não respondeu. */
export async function installedPlugins(options: ClaudeOptions): Promise<InstalledPlugin[] | null> {
  const result = await claude(["plugin", "list", "--json"], options);
  if (result.code !== 0) return null;
  try {
    const list: unknown = JSON.parse(result.stdout);
    if (!Array.isArray(list)) return null;
    return list.filter(
      (p): p is InstalledPlugin =>
        typeof p?.id === "string" &&
        /^vibe-dome@[\w.-]+$/.test(p.id) &&
        typeof p.installPath === "string" &&
        typeof p.scope === "string",
    );
  } catch {
    return null;
  }
}
