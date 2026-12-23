# Progresso

Registro do estado real e ponto de retomada entre sessões. Só entra aqui o que foi verificado, com comandos e saídas. Funcionalidade não listada como concluída não está implementada.

## Ponto de retomada

> Atualize esta seção ao final de cada entrega. Um agente novo deve começar por ela.

**Última atualização:** 2026-12-23

**Onde paramos:** etapa 1 em andamento. PR #4: contrato, limites, nomes e versões, base local, `LOOKALIKE` e `IMPORT_NAME`. PR #5: faixas de versão, HTTP com cache e prazo, clientes de npm, PyPI e OSV, as regras restantes e o motor `Engine.evaluate`, que acerta os 17 casos de pacote do benchmark (com e sem rede) que não dependem da árvore.

**Próximo passo:** etapa 1, terceira PR:

1. Resolução da árvore sem executar código (npm `install --package-lock-only --ignore-scripts --before`; pip `--dry-run --report --only-binary :all:` e uv), avaliando cada nó com `Engine.evaluate(pedido, { path })`. Destrava os casos `synthetic-npm-fresh-transitive-cutoff` e `synthetic-npm-malicious-third-level` (hoje `it.todo` em `packages/core/test/engine.test.ts`).
2. Análise incremental contra o lockfile.
3. CLI `check` e `scan` (`--json`; saída 0, 1 ou 2) e o runner do benchmark.
4. Decidir a allowlist de scripts no npm.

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
| 1 — Núcleo e CLI | Em andamento | #4, #5 |
| 2 — Hook do Claude Code | Pendente | — |
| 3 — Plugin e versão 0.1 | Pendente | — |

## Registro

### 2026-12-23 — Etapa 1, parte 2: clientes, regras e motor (PR #5)

Entregue:

- `ranges.ts`: faixas do npm (`^`, `~`, `x`, hífen, `||`, comparadores, regra de pré-release) e da PEP 440 (`==`, `!=`, `~=`, `===`, `.*`, comparadores). Sintaxe não entendida devolve `null`, e o motor decide `UNVERIFIABLE`.
- `http.ts`: requisição JSON com prazo por chamada, `redirect: "error"`, cache em memória e em disco (`~/.vibe-dome/cache`, arquivos `0600`, gravação atômica). 200 e 404 vão para o cache; 5xx, 429 e falha de rede viram `NetworkError` (cai no modo offline); outro status ou corpo que não é JSON vira `MalformedResponseError` (`UNVERIFIABLE`).
- Clientes `npm.ts`, `pypi.ts` e `osv.ts`, que montam um `PackageMetadata` igual para os dois registries.
- `resolve.ts`: versão que seria instalada com o corte de 3 dias (ADR-0007). Sem faixa, a maior versão madura até a dist-tag `latest`.
- Regras, uma por arquivo em `rules/`: `NOT_FOUND`, `KNOWN_MALWARE`, `NEW_PACKAGE`, `FRESH_VERSION` (não se aplica se a versão nova corrige falha que o OSV lista para a madura), `REMOVED_VERSION`, `INSTALL_SCRIPT` e `UNTRUSTED_SOURCE`.
- `engine.ts`: origem, checagens rápidas na base, modo offline (ADR-0012), metadados e OSV, prazo total de 8 s. `suggest.ts`: sugestão por `IMPORT_NAME`, `LOOKALIKE`, `FRESH_VERSION` e, para `NOT_FOUND`, o popular mais próximo no mesmo escopo.
- Fixtures regravadas: o packument guarda `scripts` só com `preinstall`, `install` e `postinstall`, e o OSV é gravado para a versão que o motor resolve (`osv-resolved.json`, calculada pelo próprio `resolveVersion`), no lugar da `latest`.
- `tsconfig.base.json` com `erasableSyntaxOnly`: o Node executa os scripts em TypeScript só removendo tipos, e `constructor(private x)` quebrava o `fixtures:record`.
- Varredura de segredos (na PR #4): `.gitleaks.toml` e `.github/secret_scanning.yml` ignoram só `packages/core/data/malicious-*.txt`. O gitleaks leu o hash do commit do ossf como token do Sourcegraph, e o GitHub leu o nome `@wxplugin-types/wxf51d01cf670e28d3` como App ID do WeChat. O alerta 1 do GitHub foi fechado como falso positivo.

Decisões e fatos novos:

- Versão exata de um popular sem rede (`axios@4.2.0` offline) resulta em `UNVERIFIABLE`, como o caso `synthetic-npm-fresh-version-explicit` já pedia. O ADR-0012 dizia o contrário e foi corrigido: o ataque típico a um popular, a conta sequestrada, publica justamente uma versão nova fixada.
- Na gravação, a `latest` do axios (1.23.0) tinha 1 dia; com o corte, o motor resolve a 1.22.0, fora do OSV. A tabela da SPEC foi atualizada.

Verificação:

```
$ pnpm lint
Checked 90 files in 22ms. No fixes applied.
$ pnpm typecheck
benchmark typecheck: Done
packages/core typecheck: Done
packages/cli typecheck: Done
$ pnpm test
 Test Files  11 passed (11)
      Tests  220 passed | 2 todo (222)
```

Os 2 `todo` são os casos que dependem da árvore (próxima PR).

### 2026-12-23 — Etapa 1, parte 1: contrato, base local e regras de nome (PR #4)

Entregue:

- `packages/core/src/types.ts` (contrato da SPEC) e `limits.ts` (todos os limites num lugar só). `benchmark/src/cases.ts` passa a importar os códigos do core.
- `names.ts`: nome canônico (PEP 503 no PyPI), escopo, esqueleto com separadores e caracteres parecidos (`rn`→`m`, `0`→`o`, `1`/`i`/`l`), distância de edição com transposição e parada antecipada, afixos de imitação.
- `versions.ts`: comparação de versões (SemVer e aproximação da PEP 440) e faixas do OSV.
- Base local (ADR-0011): `scripts/update-base.ts` gera `packages/core/data/` em cerca de 1 minuto. Populares do npm pela lista `npm-high-impact` com downloads da API oficial (pacotes com escopo ficam `null`, porque a API em lote não os aceita e consultá-los um a um esbarrou no limite de taxa: a primeira tentativa passou de 20 minutos e foi interrompida). Maliciosos do `ossf/malicious-packages` pela árvore do git, sem baixar os registros; para pacotes populares, só as versões ou faixas afetadas: 59 no npm (ex.: `axios 0.30.4,1.14.1`, `fsevents [1.0.0,1.2.11)`) e 11 no PyPI. Nenhum pacote popular ficou condenado inteiro.
- Achado durante a gravação: o primeiro script marcava `fsevents` como malicioso inteiro, porque o registro `MAL-2023-462` só traz uma faixa (`>=1.0.0 <1.2.11`), sem lista de versões. Corrigido guardando faixas; há teste.
- `data/import-names.json`: 37 nomes de import, cada um conferido no PyPI em 23/12/2026 (inexistente, placeholder ou sem relação). Alternativas legítimas (`jwt`, `kafka`, `jose`, `psycopg2`) ficaram fora de propósito.
- Regras `LOOKALIKE` e `IMPORT_NAME`. Na `LOOKALIKE`: pacote popular nunca é imitação; candidato com uso relevante (10.000 downloads por semana, ou 1/100 do alvo) ou estabelecido (365 dias e 5 versões) não é imitação; nomes até 3 caracteres só por caractere parecido ou separador.
- ADR-0012: sem rede, decide pelo pacote pedido e pela base local. A SPEC foi ajustada na coluna offline.

Correção da SPEC por evidência: escopos do npm têm dono. Dentro de um escopo popular (`@types`, `@aws-sdk`) só a organização publica, então não há imitação. O caso `@types/nod` passou de `LOOKALIKE` para `NOT_FOUND` com sugestão de `@types/node`.

Medição de falso positivo (sem rede, sem downloads do candidato): rodando `LOOKALIKE` nos 18.003 pacotes da lista `npm-high-impact` fora do top 5.000, todos legítimos:

| Versão da regra | Marcados | Taxa |
|---|---|---|
| Primeira (escopo desconhecido + nome popular = imitação) | 733 | 4,07% |
| Escopo com dono e nomes até 9 caracteres com distância 1 | 290 | 1,61% |

Sem rede esses pacotes já resultam em `UNVERIFIABLE` (ADR-0012), então a decisão não muda; com rede, os downloads ou o sinal de estabelecido os liberam. A medição com rede entra no benchmark da etapa 3. Tempo: 3,3 ms por pacote.

Evidência local (macOS, Node 22.23.2): `pnpm lint` sem avisos, `pnpm typecheck` ok nos três pacotes, `pnpm test` com 115 testes passando.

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
