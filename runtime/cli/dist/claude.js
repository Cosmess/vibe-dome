// O que o Claude Code instalado diz sobre si: versão e plugins. Só leitura, menos `uninstall`.
const TIMEOUT_MS = 30_000;
export async function claude(args, options) {
    const { runner, cwd, platform } = options;
    const direct = await runner("claude", args, { cwd, timeoutMs: TIMEOUT_MS });
    if (direct.code === 0 || platform !== "win32")
        return direct;
    // Instalado pelo npm, no Windows o `claude` é um .cmd, que só o cmd executa.
    return runner("cmd.exe", ["/d", "/c", "claude", ...args], {
        cwd,
        timeoutMs: TIMEOUT_MS,
        env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" },
    });
}
/** As instalações do vibe-dome; null quando o Claude Code não respondeu. */
export async function installedPlugins(options) {
    const result = await claude(["plugin", "list", "--json"], options);
    if (result.code !== 0)
        return null;
    try {
        const list = JSON.parse(result.stdout);
        if (!Array.isArray(list))
            return null;
        return list.filter((p) => typeof p?.id === "string" &&
            /^vibe-dome@[\w.-]+$/.test(p.id) &&
            typeof p.installPath === "string" &&
            typeof p.scope === "string");
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=claude.js.map