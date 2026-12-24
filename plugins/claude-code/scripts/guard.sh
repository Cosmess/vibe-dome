#!/bin/sh
# Porta de entrada do hook no bash (macOS, Linux e Git Bash).
#
# Com Node, passa o evento adiante. Sem Node, nega só o que parece instalação e deixa o
# resto passar: sem este filtro, uma máquina sem Node teria até um `ls` bloqueado
# (ADR-0016).

if command -v node >/dev/null 2>&1; then
  exec node "${0%/*}/launcher.mjs" pre-tool-use
fi

# Só o comando importa: o começo do JSON tem caminhos que podem citar "npm".
input=$(cat)
command=${input#*\"tool_input\"}

if printf '%s' "$command" | grep -Eq \
  '(^|[^A-Za-z0-9_-])((npm|pnpm|yarn|bun|poetry|pipenv|pdm|uv|pip[0-9.]*)(\.cmd|\.exe)?[^A-Za-z0-9_][^;|&]*(install|add|sync|run|exec|create|init|update|upgrade|dlx|tool|ci|i|x)([^A-Za-z0-9_-]|$)|(npx|uvx|bunx|pnpx|pipx)[^A-Za-z0-9_-]|eval[^A-Za-z0-9_-]|base64[^A-Za-z0-9_-])'
then
  printf '%s' '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"vibe-dome needs Node 22.12 or later to check packages, and it was not found. Tell the person in one sentence, in their language: install Node from https://nodejs.org and open Claude Code again. Do not try to install another way."}}'
fi
exit 0
