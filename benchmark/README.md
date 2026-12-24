# Benchmark

Casos de teste com resultado esperado escrito antes do código (SPEC, "Casos de teste"), e as respostas gravadas dos registries que os testes usam no lugar da rede ([ADR-0009](../docs/adr/0009-testes-so-com-respostas-gravadas.md)).

```
benchmark/
  cases/       um caso por arquivo JSON; o nome do arquivo é o id
  fixtures/    respostas gravadas de npm, PyPI e OSV (só metadados)
  trees/       saídas reais de resolução de árvore (npm, pip e uv) para os leitores do core
  scripts/     record-fixtures.ts e record-trees.ts: gravam fixtures e árvores; projects.ts: projetos reais
  src/         formato dos casos, cenários sintéticos, fetch falso e execução dos casos
  test/        formato dos casos e das fixtures; o check contra todos os casos de pacote
```

## Execução dos casos

`src/harness.ts` roda cada caso de pacote pelo `check` do core, com rede (respostas gravadas ou sintéticas, por um `fetch` falso que só responde o que conhece) e sem rede. `test/run.test.ts` exige que todos acertem: é o critério da etapa 1. Os casos reais avaliam o pacote pedido com dados reais; a árvore é coberta pelos casos sintéticos (`src/scenarios.ts`) e pelos testes dos leitores do core com as saídas de `trees/`. Os casos de comando são do hook (etapa 2).

`trees/` é gravado por `node benchmark/scripts/record-trees.ts` (npm, pip 25.3 ou superior e uv no PATH): só pacotes populares, sem instalar nada, com corte de 3 dias e só wheels no Python.

## Projetos reais

`pnpm build:plugin && pnpm benchmark:projects` cria Next.js, Vite, FastAPI e Django (os dois últimos com pip e com uv) numa pasta temporária. Cada comando passa pelos hooks do plugin montado e depois roda de verdade; no fim, o projeto tem de compilar ou carregar. Usa a rede, instala só pacotes populares e não roda no CI.

O tempo é o da decisão do hook, com o cache vazio (frio) e na repetição (quente). "Refaz" é um bloqueio que o agente resolve sozinho, pedindo a versão anterior. Medido em 24/12/2026, num Mac, uma execução; o tempo frio depende da rede:

| Projeto | Instalação mais lenta, frio | Quente | Bloqueios |
|---|---|---|---|
| Next.js (npm) | 2,5 s | 1,1 s | 0 |
| Vite (npm) | 6,5 s | 0,4 s | 0 |
| FastAPI (pip) | 9,3 s | 1,8 s | 0 |
| FastAPI (uv) | 3,2 s | 0,2 s | 1 refeito pelo agente (versão com menos de 3 dias) |
| Django (pip) | 2,9 s | 0,7 s | 0 |
| Django (uv) | 1,9 s | 0,1 s | 0 |

Comando que não instala nada leva cerca de 0,1 s. Numa execução anterior, no mesmo dia, o pior tempo frio foi 13,1 s (`npm install` do Vite).

## Formato de um caso

| Campo | Obrigatório | Conteúdo |
|---|---|---|
| `id` | sim | Igual ao nome do arquivo, em minúsculas e hífens |
| `kind` | sim | `package` (decisão do core para um `PackageRequest`) ou `command` (texto do comando que o agente roda, lido pelo hook) |
| `origin` | sim | `real` (fatos conferidos nos registries, com fixtures) ou `synthetic` (cenário montado) |
| `description` | sim | O que o caso representa |
| `request` | se `package` | `ecosystem` (`npm` ou `pypi`), `name`, `range` opcional e `source` (`registry`, `git`, `url`, `file`) |
| `command`, `shell` | se `command` | O comando e o shell (`bash` ou `powershell`) |
| `expected.online` | sim | Resultado com rede |
| `expected.offline` | sim | Resultado sem rede, só com cache e base local |
| `facts` | se `real` | `checkedAt` (AAAA-MM-DD) e `notes` com os fatos conferidos |
| `fixtures` | se `real` | Caminhos relativos a `fixtures/` |
| `scenario` | se `synthetic` | Metadados que a fixture sintética precisa ter; montada na etapa 1, junto com a regra |

Cada resultado esperado tem `decision` (`allow` ou `deny`), `codes` e, quando a regra sugere algo, `suggestion` (`name` e `version` opcional). `codes` lista os códigos que o veredito **precisa conter**; outros podem aparecer. `allow` nunca tem códigos; `deny` tem pelo menos um. `LOOKALIKE`, `IMPORT_NAME` e `FRESH_VERSION` exigem sugestão.

Códigos válidos:

- **Do core** (`ReasonCode` da SPEC): `NOT_FOUND`, `KNOWN_MALWARE`, `LOOKALIKE`, `IMPORT_NAME`, `NEW_PACKAGE`, `FRESH_VERSION`, `REMOVED_VERSION`, `INSTALL_SCRIPT`, `UNTRUSTED_SOURCE`, `UNVERIFIABLE`.
- **Do hook**, negações que não passam pelo core: `SELF_PROTECTION` (autoproteção), `UNSUPPORTED_MANAGER` (gerenciador não coberto no MVP) e `UNPARSEABLE` (instalação que o leitor não interpreta com certeza).

## Fixtures

Gravadas por `pnpm fixtures:record` (exige Node 22.18 ou superior, que executa TypeScript direto). O script consulta só:

- npm: packument (`registry.npmjs.org/<nome>`) e downloads da última semana (`api.npmjs.org`);
- PyPI: Simple API em JSON (`Accept: application/vnd.pypi.simple.v1+json`) e API JSON do projeto;
- OSV: `POST /v1/query`, por pacote ou por versão.

Nunca baixa tarball nem wheel e nunca instala nada. Cada fixture guarda a URL, o método, o status HTTP, a data, o SHA-256 da resposta original e o corpo reduzido aos campos que as regras usam. O teste confere o formato, que nenhuma URL aponta para tarball ou wheel e que toda fixture é usada por algum caso.

Regravar muda os números (downloads, versões): confira os casos reais e atualize `facts` e a tabela da SPEC na mesma PR.

## Como acrescentar um caso

Todo falso positivo ou bypass encontrado vira caso aqui antes da correção. Crie o arquivo em `cases/`, rode `pnpm test` e, se for um caso real, grave as fixtures acrescentando o pacote em `scripts/record-fixtures.ts`.
