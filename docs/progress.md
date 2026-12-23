# Progresso

Registro do estado real e ponto de retomada entre sessões. Só entra aqui o que foi verificado, com comandos e saídas. Funcionalidade não listada como concluída não está implementada.

## Ponto de retomada

> Atualize esta seção ao final de cada entrega. Um agente novo deve começar por ela.

**Última atualização:** 2026-12-23

**Onde paramos:** etapa 0 concluída do lado do código: monorepo pnpm com `packages/core` e `packages/cli` vazios, CI em Ubuntu, macOS e Windows (Node 22.12.0 e 24), fixtures gravadas só com metadados e 32 casos em `benchmark/cases` com resultado esperado online e offline, validados por teste. Falta só a reserva dos nomes, que é do humano.

**Próximo passo:** etapa 1, nesta ordem:

1. Tipos do contrato em `packages/core` (`PackageRequest`, `ReasonCode`, `Finding`, `Verdict`) e o arquivo único de limites; `benchmark/src/cases.ts` passa a importar os códigos de lá.
2. Regra `LOOKALIKE`, uma por arquivo, com `axxios`, `axios` e `preact` como primeiros testes, usando as fixtures gravadas. Montar as fixtures sintéticas de cada regra junto com ela (campo `scenario` dos casos).
3. Depois as demais regras, os clientes de npm, PyPI e OSV, a base local, a resolução da árvore e `check`/`scan`.
4. No começo da etapa 1, decidir como funciona a allowlist de scripts no npm (ROADMAP).

**Pendências do humano:** reservar `vibe-dome` e a organização `@vibe-dome` no npm (com `@vibe-dome/canary`) e `vibe-dome` no PyPI. Em 23/12/2026 os três nomes estavam livres (`npm view` e `pypi.org/pypi/vibe-dome/json` devolveram 404).

**Particularidades do ambiente (macOS):**
- Node 22.23.2 e pnpm 12.30.1 locais; o CI fixa a versão do pnpm pelo campo `packageManager`.
- O `minimumReleaseAge` do `pnpm-workspace.yaml` recusa versões com menos de 3 dias: ao atualizar uma dependência, escolha uma versão mais antiga que isso.
- O Biome 2.6 formata Markdown; por isso o `biome.json` exclui `**/*.md`.
- Hooks instalados no Claude Code de outros projetos (o `finops-guard`) bloqueiam comandos Bash cujo texto mencione `.env`; escreva esses arquivos pela ferramenta de edição.
- `gh` autenticado como `Cosmess` (HTTPS).
- Mergear PRs empilhadas: com `gh pr merge --delete-branch` na PR de baixo, o GitHub fecha a de cima. Mude a base da de cima para `main` antes (`gh pr edit N --base main`).
- Não encadear `gh pr merge` depois de `gh pr checks --watch` sem conferir o resultado.

## Etapas

| Etapa | Estado | PR |
|---|---|---|
| Fundação da documentação | Concluída | #1 |
| 0 — Fundação (código, fixtures e casos) | Concluída (falta a reserva dos nomes) | #2 |
| 1 — Núcleo e CLI | Pendente | — |
| 2 — Hook do Claude Code | Pendente | — |
| 3 — Plugin e versão 0.1 | Pendente | — |

## Registro

### 2026-12-23 — Etapa 0: fundação (código, fixtures e casos)

Entregue:

- Monorepo pnpm 12.30.1 (`packageManager`), TypeScript 7.1.2 `strict`, Vitest 5.1.2, Biome 2.6.11, `@types/node` 22.20.8, Node 22.12 ou superior. 42 pacotes de desenvolvimento, nenhum de runtime.
- Regra 8 aplicada ao próprio repositório: `save-exact`, lockfile, `minimumReleaseAge: 4320` (3 dias), `strictDepBuilds` e nenhuma dependência autorizada a rodar script. O pnpm recusou o Biome 2.6.12, publicado em 22/12/2026; ficou a 2.6.11.
- `packages/core` e `packages/cli` vazios, com o comentário da etapa que os preenche.
- `test/no-network.ts` bloqueia `fetch` e `net.Socket.connect` em todos os testes.
- CI: matriz Ubuntu, macOS e Windows × Node 22.12.0 e 24 (lint, tipos, testes e build), `pnpm audit`, gitleaks; Dependabot com cooldown de 3 dias; actions fixadas por SHA.
- `benchmark/scripts/record-fixtures.ts`: 30 fixtures gravadas em 23/12/2026 (264 KB), só metadados, com URL, status, data e SHA-256 da resposta original.
- 32 casos em `benchmark/cases`: 9 reais (os 8 da tabela da SPEC e `requests`) e 23 sintéticos (11 de pacote e 12 de comando). Formato em `benchmark/README.md`.
- SPEC: códigos do hook (`SELF_PROTECTION`, `UNSUPPORTED_MANAGER`, `UNPARSEABLE`) e fatos da tabela atualizados.

Fatos que mudaram em relação à conferência anterior da SPEC:

- `cv2`: a Simple API do PyPI responde 200 com zero arquivos e a API JSON responde 404. O nome existe, mas não há o que instalar.
- `axiosqqq`: despublicado do npm (o packument só tem `time.unpublished`); continua no OSV como `MAL-2026-4493`.
- `axois`: o npm o substituiu por `0.0.1-security`.
- `axios@1.14.1`: além de `MAL-2026-2307`, o OSV devolve 36 vulnerabilidades comuns para essa versão; só o `MAL-` bloqueia.
- Downloads semanais: `axios` 151.491.174, `axxios` 8, `preact` 64.016.317.

Evidência local (macOS, Node 22.23.2):

```
$ pnpm lint
Checked 52 files in 7ms. No fixes applied.
$ pnpm typecheck
benchmark typecheck: Done
packages/core typecheck: Done
packages/cli typecheck: Done
$ pnpm test
 Test Files  2 passed (2)
      Tests  68 passed (68)
$ pnpm build
(core e cli compilados em dist/)
```

CI da PR #2 ([run 51443228727](https://github.com/Cosmess/vibe-dome/actions/runs/51443228727)): os 8 jobs verdes. Testes em Ubuntu, macOS e Windows com Node 22.12.0 e 24, auditoria de dependências e varredura de segredos.

### 2026-12-23 — Fundação da documentação

- `docs/SPEC.md` 1.0, a partir da especificação revisada com o humano: MVP só Claude Code com npm, pip e uv; só o hook; zero burocracia (instalar o plugin é o único passo); corte de data no lugar de bloquear versões recentes; análise incremental; gerenciadores não cobertos negados.
- Decisões do humano: licença Apache-2.0, repositório no perfil pessoal (`Cosmess/vibe-dome`), README em português, inglês, chinês e russo, nome `vibe-dome` com a metáfora do domo de ferro sem citar país ou conflito.
- `ROADMAP.md`, `docs/architecture.md`, `docs/threat-model.md`, ADRs 0001 a 0010, README nos quatro idiomas e arquivos de comunidade.
- Sem código: nada a executar nesta entrega.
