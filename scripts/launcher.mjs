// Confere a versão do Node antes de carregar o hook. Só usa sintaxe antiga, para que um
// Node velho chegue até a mensagem em vez de morrer num erro de sintaxe.

const [major, minor] = process.versions.node.split(".").map(Number);

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    }),
  );
}

const INSTALLS =
  /(^|[^\w-])((npm|pnpm|yarn|bun|poetry|pipenv|pdm|uv|pip[\d.]*)(\.cmd|\.exe)?\W[^;|&]*(install|add|sync|run|exec|create|init|update|upgrade|dlx|tool|ci|i|x)([^\w-]|$)|(npx|uvx|bunx|pnpx|pipx|eval|base64|iex)[^\w-])/;

if (major > 22 || (major === 22 && minor >= 12)) {
  const { main } = await import("../runtime/hooks/dist/claude-code/bin.js");
  await main(process.argv[2]);
} else if (process.argv[2] === "session-start") {
  process.stdout.write(
    JSON.stringify({
      systemMessage: `vibe-dome precisa do Node 22.12 ou superior, e esta máquina usa o ${process.versions.node}. Atualize em https://nodejs.org e abra o Claude Code de novo. / vibe-dome needs Node 22.12 or later, and this machine has ${process.versions.node}. Update it at https://nodejs.org and open Claude Code again.`,
    }),
  );
} else if (process.argv[2] === "pre-tool-use") {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const command = input.slice(Math.max(0, input.indexOf('"tool_input"')));
  if (INSTALLS.test(command)) {
    deny(
      `vibe-dome needs Node 22.12 or later, and this machine has ${process.versions.node}. ` +
        "Tell the person in one sentence, in their language: update Node at https://nodejs.org and open Claude Code again. " +
        "Do not try to install another way.",
    );
  }
}
