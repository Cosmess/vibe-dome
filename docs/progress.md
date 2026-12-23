# Progresso

Registro do estado real e ponto de retomada entre sessões. Só entra aqui o que foi verificado, com comandos e saídas. Funcionalidade não listada como concluída não está implementada.

## Ponto de retomada

> Atualize esta seção ao final de cada entrega. Um agente novo deve começar por ela.

**Última atualização:** 2026-12-23

**Onde paramos:** fundação da documentação (SPEC 1.0, ROADMAP, arquitetura, modelo de ameaças, ADRs 0001 a 0010, README em quatro idiomas e arquivos de comunidade). Ainda não há código.

**Próximo passo:** etapa 0, parte de código:

1. Monorepo com `packages/core` e `packages/cli` vazios, scripts da raiz (`build`, `test`, `lint`, `typecheck`) e CI em Ubuntu, macOS e Windows.
2. Gravar as fixtures da tabela de casos da SPEC consultando só metadados (packument, downloads, OSV, Simple API do PyPI). Nunca baixar tarball nem instalar.
3. Escrever os casos em `benchmark/cases` e um teste que valide o formato deles.
4. Rodar lint, typecheck e testes, registrar aqui e parar para revisão.

Depois, na etapa 1: tipos do contrato e regra `LOOKALIKE`, com `axxios`, `axios` e `preact` como primeiros testes.

**Pendências do humano:** reservar `vibe-dome` e a organização `@vibe-dome` no npm (com `@vibe-dome/canary`) e `vibe-dome` no PyPI. Em 23/12/2026 os três nomes estavam livres (`npm view` e `pypi.org/pypi/vibe-dome/json` devolveram 404).

**Particularidades do ambiente (macOS):**
- Node 22.23.2 e pnpm 12 locais; o CI fixa a versão do pnpm pelo campo `packageManager`.
- `gh` autenticado como `Cosmess` (HTTPS).
- Mergear PRs empilhadas: com `gh pr merge --delete-branch` na PR de baixo, o GitHub fecha a de cima. Mude a base da de cima para `main` antes (`gh pr edit N --base main`).
- Não encadear `gh pr merge` depois de `gh pr checks --watch` sem conferir o resultado.

## Etapas

| Etapa | Estado | PR |
|---|---|---|
| Fundação da documentação | Concluída | #1 |
| 0 — Fundação (código, fixtures e casos) | Pendente | — |
| 1 — Núcleo e CLI | Pendente | — |
| 2 — Hook do Claude Code | Pendente | — |
| 3 — Plugin e versão 0.1 | Pendente | — |

## Registro

### 2026-12-23 — Fundação da documentação

- `docs/SPEC.md` 1.0, a partir da especificação revisada com o humano: MVP só Claude Code com npm, pip e uv; só o hook; zero burocracia (instalar o plugin é o único passo); corte de data no lugar de bloquear versões recentes; análise incremental; gerenciadores não cobertos negados.
- Decisões do humano: licença Apache-2.0, repositório no perfil pessoal (`Cosmess/vibe-dome`), README em português, inglês, chinês e russo, nome `vibe-dome` com a metáfora do domo de ferro sem citar país ou conflito.
- `ROADMAP.md`, `docs/architecture.md`, `docs/threat-model.md`, ADRs 0001 a 0010, README nos quatro idiomas e arquivos de comunidade.
- Sem código: nada a executar nesta entrega.
