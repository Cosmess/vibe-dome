#!/bin/sh
# Depois de cada comando: só chama o Node se há script de instalação esperando a vez.
for file in "$HOME"/.vibe-dome/pending/*.json; do
  if [ -e "$file" ] && command -v node >/dev/null 2>&1; then
    exec node "${0%/*}/launcher.mjs" post-tool-use
  fi
  break
done
cat >/dev/null
