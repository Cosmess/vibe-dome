# ADR-0003: Monorepo TypeScript com pnpm, Vitest e Biome

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

O vibe-dome tem um núcleo reutilizável (core), uma CLI, o hook e, depois do MVP, um proxy e outros adaptadores. O público usa Node e Python; o Claude Code e os gerenciadores npm já trazem um ecossistema JavaScript.

## Decisão

Monorepo com pnpm workspaces em TypeScript `strict`, ESM, Node 22.12 ou superior. Vitest para testes, Biome para lint e formatação. `fetch` nativo para HTTP e a distância entre nomes implementada no projeto, para manter as dependências de runtime perto de zero. Versões exatas e lockfile no repositório; o pnpm é fixado pelo campo `packageManager`.

## Alternativas consideradas

- Python: natural para PyPI, mas obrigaria Python na máquina de quem só faz Node e não tem bom encaixe com o plugin.
- Go ou Rust com binário único: resolve o runtime do hook, mas afasta contribuições e duplica o esforço do MVP. Fica como alternativa na decisão do runtime do hook (etapa 2).
- ESLint e Prettier: mais dependências e configuração que o Biome para o mesmo resultado.

## Consequências

O hook depende de Node, o que conflita com a regra de zero burocracia para quem só faz Python. Essa questão fica em aberto na SPEC e precisa de um ADR antes da etapa 2.
