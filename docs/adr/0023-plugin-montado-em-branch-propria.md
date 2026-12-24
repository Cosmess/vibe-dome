# ADR-0023: Plugin montado numa branch própria, com a CLI dentro

- **Estado:** Aceito
- **Data:** 2026-12-24

## Contexto

O Claude Code instala um plugin copiando os arquivos de uma fonte; não roda `pnpm install` nem build. O plugin precisa do JavaScript compilado e da base local, cerca de 6 MB gerados. Além disso, o agente precisa da CLI (`check`, `scan`, `doctor`) sem depender de um pacote no npm, que nasceria com menos de 30 dias e seria negado pelo próprio vibe-dome.

## Decisão

- O `marketplace.json` fica na `main`, e a entrada aponta para a branch `plugin` do mesmo repositório. A pessoa roda `/plugin marketplace add Cosmess/vibe-dome` e `/plugin install vibe-dome`.
- A fonte é `url`, com endereço HTTPS. Com a fonte `github`, a tela `/plugin` tentou clonar por SSH e a instalação falhou para quem não tem chave no GitHub.
- A branch `plugin` só tem o plugin montado. `pnpm plugin:branch` grava o commit localmente, a partir de uma árvore limpa, com o commit de origem na mensagem. Publicar é o `git push`, feito com autorização do humano.
- A versão fica só no `plugin.json`. O Claude Code atualiza quem já instalou quando ela muda.
- A CLI vai em `bin/`, que o Claude Code põe no PATH do Bash enquanto o plugin está ligado.
- O agente e a skill são gerados de `agent/vibe-dome.md`, em inglês, com a instrução de responder na língua da pessoa. A skill libera de antemão só `check`, `scan` e `doctor`, que não instalam nem mudam nada. A opção `--python`, que rodava um executável qualquer, saiu da CLI.

## Alternativas consideradas

- **Gravar o gerado na `main`:** cada PR traria milhares de linhas geradas, e uma mudança na `main` chegaria a quem instalou sem passar por uma versão.
- **Fonte `npm`:** depende de a conta existir e acrescenta um registry entre o repositório e a pessoa.
- **Fonte `archive`:** exige um arquivo numa release e o hash atualizado a cada versão.

## Consequências

- Até a branch `plugin` ser enviada, `/plugin install` falha. É o que se quer antes da 0.1.
- Um plugin com `bin/` não é instalado no claude.ai nem no Cowork, segundo a documentação. O MVP cobre só o Claude Code.
- Na ferramenta PowerShell, a CLI usa `bin/vibe-dome.cmd`; não foi testado se essa ferramenta recebe a pasta no PATH.
