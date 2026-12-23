# ADR-0008: Gerenciadores não cobertos são negados

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

O MVP analisa só npm, pip e uv. Se o hook deixasse passar `pnpm`, `yarn`, `bun` ou `poetry`, um agente bloqueado no `npm` contornaria o bloqueio trocando de gerenciador.

## Decisão

O leitor reconhece os comandos de instalação de `pnpm`, `yarn`, `bun`, `bunx` e `poetry` só para negá-los, com a mensagem de que o vibe-dome ainda não analisa esse gerenciador e de que o humano pode rodar o comando no próprio terminal.

## Alternativas consideradas

- Deixar passar: contorno trivial.
- Analisar como se fosse npm: lockfiles e semânticas diferentes dariam decisões erradas.

## Consequências

Quem usa pnpm ou poetry no Claude Code será bloqueado em toda instalação até a etapa 4. É o preço de não ter um contorno trivial; o benchmark e a avaliação do MVP dizem se isso afasta usuários.
