# Arquitetura

Visão de alto nível do vibe-dome no MVP. Os detalhes de cada regra e do contrato estão na [SPEC](SPEC.md); as razões das escolhas, nos [ADRs](adr/README.md).

## Fluxo

```
                 Claude Code
                      │  PreToolUse (Bash, edição de arquivo)
                      ▼
┌──────────────────────────────────────────────────────┐
│ packages/hooks                                       │
│  leitor de comandos ──► PackageRequest[]             │
│  autoproteção          (ou negação direta)           │
│  adaptador Claude Code ◄── Verdict                   │
└──────────────┬───────────────────────────────────────┘
               │ chamada de função, no mesmo processo
               ▼
┌──────────────────────────────────────────────────────┐
│ packages/core                                        │
│  resolução da árvore (sem executar código)           │
│  regras: NOT_FOUND, KNOWN_MALWARE, LOOKALIKE, ...    │
│  clientes npm, PyPI e OSV ◄─► cache em disco         │
│  base local (populares e maliciosos)                 │
└──────────────┬───────────────────────────────────────┘
               ▼
      allow: silêncio, a instalação segue
      deny:  motivo curto + sugestão; o agente explica
```

## Pacotes

| Pacote | Responsabilidade | Depende de |
|---|---|---|
| `packages/core` | Contrato (`PackageRequest`, `Finding`, `Verdict`), regras, clientes de registry e OSV, cache, base local, resolução da árvore | Nada interno |
| `packages/cli` | `check`, `scan`, `allow`, `doctor` e `remove`; textos em português e inglês | `core`, `hooks` (textos dos achados e exceções) |
| `packages/hooks` | Leitor de comandos, autoproteção e adaptador do Claude Code (`PreToolUse` e `SessionStart`) | `core` |
| `plugins/claude-code` | Plugin distribuído: `hooks/hooks.json`, lançadores, `bin/vibe-dome`, agente e skill. `pnpm build:plugin` gera o `runtime/`, o agente e a skill, fora do git; a versão distribuída fica na branch `plugin` ([ADR-0023](adr/0023-plugin-montado-em-branch-propria.md)) | `core`, `hooks` e `cli` (copiados) |
| `agent/` | Fonte única das instruções do agente e o build do formato do Claude Code | — |
| `benchmark/` | Casos, fixtures gravadas e, depois, o script de medição | `core` (a partir da etapa 1) |

Regra de dependência: `core` não importa nada de `cli`, `hooks` ou do terminal, e não sabe qual agente o chamou. O teste `packages/core/test/architecture.test.ts` garante isso: o core só importa `node:` e arquivos do próprio `src`. O `hooks` só importa `node:`, o `core` e arquivos do próprio `src` (`packages/hooks/test/architecture.test.ts`).

## Entrada do hook

O `hooks.json` chama um lançador pequeno: `guard.sh` no Bash (inclusive no Git Bash), `guard.ps1` no PowerShell. Com Node, ele passa o evento ao `launcher.mjs`, que confere a versão e carrega o hook. Sem Node, ou com Node antigo, só o que parece instalação é negado, com a orientação de instalar o Node; um `ls` passa ([ADR-0016](adr/0016-hook-roda-com-o-node-da-maquina.md)). Nas ferramentas de edição, sem Node a autoproteção não roda e a edição passa.

`pnpm smoke:plugin` lê o `hooks.json` e roda cada entrada como o Claude Code faz, nos três sistemas do CI.

## Decisão

1. O hook recebe o comando que o agente quer rodar.
2. O leitor ([ADR-0017](adr/0017-leitor-de-shell-proprio.md)) transforma o texto numa árvore de comandos e, dela, em zero ou mais instalações (`InstallRequest`): pacotes, arquivos de requisitos, projeto e a pasta em que rodam. Texto que só menciona instalação (`echo`, `grep`, mensagem de commit) não gera pedido. Comando de instalação ambíguo gera negação (falha fechada). Gerenciador não coberto (`pnpm`, `yarn`, `bun`, `poetry`) gera negação com mensagem própria.
3. A autoproteção roda antes: tentar `vibe-dome allow`, trocar registry, religar scripts ou editar a configuração do vibe-dome é negado sem consultar o core.
4. O core resolve a árvore (npm: `npm install --package-lock-only --ignore-scripts` em pasta temporária; Python: `pip install --dry-run --report` ou `uv pip compile`, só wheels), compara com o lockfile existente e analisa só o que mudou.
5. Cada regra devolve zero ou mais `Finding`. Qualquer `Finding` bloqueante resulta em `deny`. O core devolve códigos e evidências; o texto é montado fora dele.
6. O adaptador traduz o `Verdict` para o JSON do `PreToolUse`. Liberado não imprime nada; bloqueado responde `deny` com motivo e sugestão.

## Prazos e falhas

- Prazo interno de 100 segundos por comando, com limites menores por pacote, requisição e árvore ([ADR-0019](adr/0019-prazos-do-hook.md)); ao estourar, `deny`. O timeout do hook no Claude Code é maior que esse prazo.
- Erro de rede: o core usa o cache e a base local; se não conseguir decidir, `UNVERIFIABLE` e `deny`.
- Exceção não tratada no hook: o processo captura tudo no ponto de entrada e responde `deny`, porque um erro de hook no Claude Code deixa passar.

## Proteções da sessão

O hook `SessionStart` define, só para os comandos do Claude, só wheels e corte de data de 3 dias (npm e pip), sem alterar `~/.npmrc` ou `pip.conf`. Na primeira sessão, passa um nome falso pelo hook inteiro, sem rede, e mostra uma linha confirmando que o domo está ativo.

Script de instalação do npm fora da allowlist não roda. Os da allowlist que o npm pulou são executados pelo `PostToolUse`, depois que a instalação termina ([ADR-0020](adr/0020-protecoes-da-sessao.md)). O plano fica em `~/.vibe-dome/pending` até lá.

## Estado local

`~/.vibe-dome/`: cache dos registries e do OSV, exceções registradas por `allow` (com motivo, versão e data), planos de scripts à espera, projetos aprovados nas últimas 24 horas e a marca de que o teste da primeira sessão passou, com a data da última sessão (usada pelo `doctor`). Nada disso sai da máquina; não há telemetria.

## Depois do MVP

O proxy local (etapa 6) reutiliza o mesmo core e vê downloads feitos por scripts e pelo terminal. Codex, Copilot e Cursor entram como novos adaptadores em `packages/hooks`, sem mudar o leitor nem o core.
