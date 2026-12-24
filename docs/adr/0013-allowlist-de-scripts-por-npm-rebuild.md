# ADR-0013: Allowlist de scripts do npm por `npm rebuild`

- **Estado:** Aceito, ajustado pelo [ADR-0020](0020-protecoes-da-sessao.md) (os scripts não são desligados por variável)
- **Data:** 2026-12-23

## Contexto

Nas sessões do Claude os scripts de instalação ficam desligados (SPEC, "Scripts"). Isso quebra pacotes populares que precisam do script, como o esbuild, que instala o binário da plataforma no `postinstall`. A SPEC pede uma allowlist curta, no estilo do `onlyBuiltDependencies` do pnpm, e manda definir no começo da etapa 1 como rodar só os scripts dos pacotes da lista. O npm não tem allowlist nativa.

O manual do `npm rebuild` (conferido no npm 12.2) diz que o comando executa os scripts de ciclo de vida (`preinstall`, `install`, `postinstall`, `prepare`) e que, com nomes ou versões, só nos pacotes indicados. O próprio manual cita o caso de uso: instalar com `--ignore-scripts` e depois escolher quais pacotes construir.

## Decisão

- O install roda sempre com scripts desligados.
- Depois dele, o vibe-dome roda `npm rebuild <nome>@<versão> --ignore-scripts=false` só para os pacotes que estão na allowlist, têm script de instalação no lockfile (`hasInstallScript`), são nós novos da árvore e passaram pela verificação.
- O core devolve esse plano no resultado do `check` (`scripts.run`). Os pacotes com script fora da lista aparecem em `scripts.skipped`, para o agente explicar se algo deixar de funcionar.
- A lista fica em `packages/core/data/scripts-allowlist.json`, com o motivo de cada entrada, conferido no registry. Ela é revisada a cada release, e a inclusão de um pacote é pedida por issue.
- Quem executa o `rebuild` é o hook (etapa 2). O core não executa script.

Lista inicial, conferida em 23/12/2026:

| Pacote | Script |
|---|---|
| `esbuild` | `postinstall` (`node install.js`) na 0.28.2 |
| `@prisma/engines` | `postinstall` na 7.10.1, dependência do `prisma` 7 |
| `prisma` | `preinstall` na linha 6.x; a 8.0.1 não tem script |
| `@prisma/client` | `postinstall` na linha 6.x; a 7.10.1 não tem script |

O `husky`, citado na SPEC como exemplo, ficou fora: a 9.1.7 não tem script de instalação (os hooks do git são instalados pelo `prepare` do projeto do usuário).

## Alternativas consideradas

- **Religar scripts e bloquear quem não está na lista:** um pacote fora da lista executaria o script antes de qualquer bloqueio.
- **Executar os scripts pelo vibe-dome, lendo o `package.json` de cada pacote:** reimplementa o ciclo de vida do npm, com variáveis de ambiente, `node-gyp` e `binding.gyp`, e erra nos detalhes.
- **Exigir pnpm para quem precisa de script:** fora do escopo do MVP (ADR-0005).

## Consequências

- O esbuild e o prisma funcionam sem o usuário mexer em nada.
- Pacote com script fora da lista instala, mas sem o script. O agente explica e indica o pedido de inclusão.
- O `rebuild` só roda depois do install. Se o install falhar no meio, nenhum script roda.
