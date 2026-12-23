# ADR-0010: Licença Apache-2.0

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

O vibe-dome é uma ferramenta de segurança open source que pode ser reaproveitada por outros projetos e empresas. A escolha estava entre MIT e Apache-2.0.

## Decisão

Licença Apache-2.0, com arquivo `NOTICE`. A concessão explícita de patentes e as regras claras de contribuição pesam a favor numa ferramenta de segurança.

## Alternativas consideradas

- MIT: mais curta, mas sem concessão de patentes.

## Consequências

Dependências precisam ter licença compatível com Apache-2.0; isso é conferido antes de cada nova dependência.
