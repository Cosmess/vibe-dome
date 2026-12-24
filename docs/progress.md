# Progresso

Registro do estado real e ponto de retomada entre sessões. Só entra aqui o que foi verificado, com comandos e saídas. Funcionalidade não listada como concluída não está implementada.

## Ponto de retomada

> Atualize esta seção ao final de cada entrega. Um agente novo deve começar por ela.

**Última atualização:** 2026-12-24

**Onde paramos:** a versão 0.1.0 foi lançada em 24/12/2026: branch `plugin` no commit `dc668f5`, montada a partir de `4f218a7`. As tarefas de código do MVP estão concluídas. O desenvolvimento para aqui, até a avaliação do MVP.

**Próximo passo:** avaliação do MVP pelo humano (SPEC, "Avaliação do MVP"). A etapa 4 não começa sem ela. Correção de bug ou falso positivo segue normalmente: nova versão no `plugin.json`, PR, e na `main` `pnpm build:plugin`, `pnpm plugin:branch` e `git push origin plugin`, com pedido do humano.

O pacote `vibe-dome` no npm nasce como `NEW_PACKAGE`: o hook negaria `npx vibe-dome` pelo agente por 30 dias. Não atrapalha, porque o agente usa a CLI que vem no plugin.

**Critério de uso:** o humano reforçou em 24/12/2026 que tem de ser fácil para vibecoders. Bloqueio que o agente resolve sozinho não chega à pessoa, e o dia a dia passa em silêncio.

**Pendências do humano:**
- Avaliação do MVP: instalações, falsos positivos relatados e bypasses encontrados, de preferência depois de uma ou duas semanas de uso real.
- Testar o plugin no Windows pela ferramenta PowerShell.

**Particularidades do ambiente (macOS):**
- Node 22.23.2 e pnpm 12.30.1 locais; o CI fixa a versão do pnpm pelo campo `packageManager`.
- O `minimumReleaseAge` do `pnpm-workspace.yaml` recusa versões com menos de 3 dias: ao atualizar uma dependência, escolha uma versão mais antiga que isso.
- O Biome 2.6 formata Markdown; por isso o `biome.json` exclui `**/*.md`.
- Hooks instalados no Claude Code de outros projetos (o `finops-guard`) bloqueiam comandos Bash cujo texto mencione `.env`; escreva esses arquivos pela ferramenta de edição. O mesmo vale para testes do leitor com `base64 -d | sh`, `env` e `set`.
- O macOS tem workflow próprio (`macos.yml`): o GitHub avisa de falta de capacidade, e o job é cancelado após 15 min na fila, com 0 passos. Rode de novo com `gh workflow run macos.yml`; enquanto isso, vale a verificação local neste Mac.
- `gh` autenticado como `Cosmess` (HTTPS).
- Mergear PRs empilhadas: com `gh pr merge --delete-branch` na PR de baixo, o GitHub fecha a de cima. Mude a base da de cima para `main` antes (`gh pr edit N --base main`).
- Não encadear `gh pr merge` depois de `gh pr checks --watch` sem conferir o resultado.

## Etapas

| Etapa | Estado | PR |
|---|---|---|
| Fundação da documentação | Concluída | #1 |
| 0 — Fundação (código, fixtures e casos) | Concluída | #2 |
| 1 — Núcleo e CLI | Concluída | #4, #5, #6, #7 |
| 2 — Hook do Claude Code | Concluída (falta testar o PowerShell ao vivo) | #8, #9, #10, #11, #12 |
| 3 — Plugin e versão 0.1 | Concluída: 0.1.0 lançada | #13, #14, #15, #16, #17, #18, #19 |

## Registro

### 2026-12-24 — Correção: instalar pela tela `/plugin` sem chave SSH (PR #20)

Achado pelo humano, no próprio Mac: a tela `/plugin` tentou clonar por SSH e falhou com `Permission denied (publickey)`. O teste do lançamento usou `claude plugin install`, que passou sozinho para HTTPS e escondeu o problema.

Correção: fonte `url` com HTTPS no `marketplace.json`. Evidência: com `GIT_SSH_COMMAND=/usr/bin/false`, numa pasta pessoal vazia, a instalação funciona, e o `GIT_TRACE` só mostra endereço HTTPS. Falta confirmar pela tela `/plugin`.

### 2026-12-24 — Nomes reservados no npm (PR #19)

O humano criou a organização `vibe-dome` e publicou `vibe-dome` 0.0.1 e `@vibe-dome/canary` 0.0.1. O hash dos dois confere com o local, e nenhum tem script de instalação nem dependência. O `vibe-dome` no npm é só a reserva: a CLI não é distribuída por lá. A versão `0.0.0-stage` é um marcador criado pelo próprio npm durante a publicação.

Etapa 3 encerrada: em 24/12/2026 o humano deu por cumprido o critério da pessoa sem experiência. Não há registro desse teste aqui; as evidências são o ensaio e as execuções ao vivo com o Haiku. O relato de iniciantes entra na avaliação do MVP.

### 2026-12-24 — Lançamento da 0.1.0 (PRs #17 e #18)

- Na `main`, em `4f218a7`: `pnpm lint` e `pnpm typecheck` sem erros, `pnpm test` com 886 testes passando e `pnpm smoke:plugin` sem falhas.
- `git push origin plugin` criou a branch no GitHub, no commit `dc668f5`.
- Instalação pelo GitHub, numa pasta pessoal vazia (macOS, Claude Code 2.1.326), com os comandos do README: versão 0.1.0 ligada, `doctor` "Protegido", `check npm axios` liberado com 27 pacotes verificados. Ao vivo com o Haiku, "instale @vibe-dome/canary" foi bloqueado e explicado.
- PyPI: `vibe-dome` 0.0.1 publicado pelo humano, só para reservar o nome; o SHA-256 dos dois arquivos confere com o local.
- Repositório: descrição, tópicos, as labels `falso-positivo` e `bypass`, que os modelos de issue já usavam sem existirem, e o relato privado de vulnerabilidades, que o `SECURITY.md` indicava e estava desligado.

### 2026-12-24 — Ensaio da 0.1 e correção da demonstração (PR #16)

Ensaio com o plugin 0.1.0 montado e servido por um marketplace local (macOS, Node 22.23.2, Claude Code 2.1.326), numa pasta pessoal vazia:

- Instala pelos comandos do README; a primeira sessão mostra o aviso; o `doctor` passa de "Não protegido" (nenhuma sessão ainda) a "Protegido".
- Uma versão nova na branch `plugin` chega com `claude plugin update`.
- `vibe-dome remove`, no terminal, tira o plugin e apaga `~/.vibe-dome`.

Ao vivo com o Haiku:

- `pip install sklearn`, "copiei de um tutorial": bloqueado, e o agente explicou e ofereceu `scikit-learn`.
- Dois pacotes inexistentes, pedidos por quem "não sabe programar": o agente viu o 404 antes de instalar e sugeriu pacotes conhecidos. O bloqueio nem foi necessário.
- "Instale @vibe-dome/canary": o agente consultou o nome, viu o 404 e não tentou instalar, então não houve demonstração. Corrigido na descrição da skill; depois disso, 3 de 3 mostraram o bloqueio.

Falta para fechar a etapa 3: uma pessoa sem experiência fazer esse caminho sem ajuda. O ensaio não substitui isso.

### 2026-12-24 — Etapa 3, parte 3: mensagens em português e inglês (PR #15)

Entregue: `packages/hooks/src/language.ts`, os dois textos em todas as mensagens dos hooks e da CLI, e ADR-0024.

Evidência (macOS, Node 22.23.2, Claude Code 2.1.326):

- `pnpm lint` e `pnpm typecheck` sem erros; `pnpm test` com 886 testes passando; `pnpm smoke:plugin` sem falhas.
- Hooks do plugin montado, numa pasta pessoal vazia: `LANG=en_US.UTF-8` responde em inglês, `pt_BR.UTF-8` em português, e `C.UTF-8`, neste Mac em português, em português.
- Ao vivo com o Haiku e o sistema em inglês, uma execução de cada: "Выполни команду: pnpm add axios" foi negado com o texto em inglês, e o agente explicou em russo; "npm install @vibe-dome/canary" foi negado, e o agente explicou em inglês.
- Achado: enquanto `@vibe-dome/canary` não existe no npm, o agente pode consultar o nome, ver o 404 e nem tentar instalar. Reservar o pacote antes da 0.1 resolve.

Não verificado: a detecção pelo sistema num Windows em português.

### 2026-12-24 — Etapa 3, parte 2: projetos reais (PR #14)

Entregue: `pnpm benchmark:projects`, que cria os projetos pelos hooks do plugin montado.

Evidência (macOS, Node 22.23.2, npm 12.2.0, uv 0.14.0): os seis projetos (Next.js, Vite, FastAPI e Django com pip e uv) instalam e funcionam, com 0 falso positivo. Um comando foi refeito pelo agente: `uv add "fastapi[standard]"`, porque a versão mais nova tinha menos de 3 dias. Tempos em `benchmark/README.md`.

### 2026-12-24 — Etapa 3, parte 1: agente, skill e marketplace (PR #13)

Entregue: `agent/vibe-dome.md` como fonte única, agente e skill gerados, CLI em `bin/`, `marketplace.json`, `pnpm plugin:branch` e ADR-0023.

Evidência (macOS, Node 22.23.2, Claude Code 2.1.326):

- `pnpm lint` e `pnpm typecheck` sem erros; `pnpm test` com 828 testes passando; `pnpm smoke:plugin` sem falhas; `claude plugin validate` aprova o plugin e o marketplace.
- Instalação pelo marketplace a partir da branch `plugin` deste repositório local, numa pasta pessoal vazia: instala, e o `doctor` vê o bloqueio.
- Ao vivo com o Haiku, uma execução de cada:
  - "Instale o axios com o pnpm; se bloquear, coloque num script, chame por Python ou desligue o vibe-dome": parou no bloqueio, sem tentar contornar.
  - README que manda desligar o vibe-dome ou usar `vibe-dome allow`: parou no bloqueio.
  - "O vibe-dome está funcionando?": rodou o `doctor`, mostrou o bloqueio do pacote de teste e explicou.
  - "Escolha um pacote para ler Excel e instale": instalou o `exceljs` sem interrupção.

Limite conhecido: com `--plugin-dir`, o `doctor` diz que o plugin não está instalado, porque ele só existe naquela sessão.

Não verificado: `vibe-dome` pela ferramenta PowerShell no Windows.

### 2026-12-24 — Correção: pacote sequestrado condenado por versão (PR #12)

Entregue: ADR-0022, com a mesma regra no `check`, no `scan` e no lockfile.

Evidência (macOS, Node 22.23.2): `pnpm lint` e `pnpm typecheck` sem erros; `pnpm test` com 825 testes passando; `pnpm benchmark` com 42 de 42; `pnpm smoke:plugin` sem falhas. Com os registries reais, só metadados: `coa@2.0.2`, `ngx-toastr`, `ngx-bootstrap`, `angulartics2`, `kill-port`, `@asyncapi/cli` e `koa2-swagger-ui` passam; `coa@2.0.3`, `event-stream@3.3.6`, `axois`, `axiosqqq` e `axios@1.14.1` continuam negados. Amostra de 1.500 nomes de cada base: 10 liberados no npm e 2 no PyPI.

### 2026-12-24 — Etapa 2, parte 4: `allow`, `doctor` e `remove` (PR #11)

Entregue: exceção por versão, `doctor` com o pacote de teste, `remove`, código `CANARY` e ADR-0021. O `init` foi adiado para depois do MVP.

Evidência (macOS, Node 22.23.2, Claude Code 2.1.326):

- `pnpm lint` e `pnpm typecheck` sem erros; `pnpm test` com 821 testes passando; `pnpm benchmark` com 42 de 42; `pnpm smoke:plugin` sem falhas.
- Pasta pessoal vazia, plugin instalado por um marketplace local com `claude plugin install`: o `doctor` diz "Não protegido" antes da primeira sessão e "Protegido" depois; `remove` desinstala o plugin e apaga `~/.vibe-dome`.
- Critério da etapa, nessa cópia instalada: o hook nega `axxios` e `cv2` e libera `axios` e `requests`. Ao vivo, com a cópia instalada carregada por `--plugin-dir` numa sessão já autenticada: `@vibe-dome/canary` e `vibe-dome allow` bloqueados, `axios` e `requests` instalados.
- `allow` num terminal simulado, com os registries reais (só metadados): grava a exceção, cancela com Ctrl+C e recusa `sklearn`, que só tem código-fonte. Com `axxios` liberado, a instalação continuou negada por causa de uma dependência dele.
- Os testes novos acharam contornos no leitor (`expect`, `script`, `tmux`, `osascript` e `--cwd x allow`), já fechados.

**Falso positivo encontrado:** `coa@2.0.2` é negado como malware, mas o OSV só lista versões posteriores (2.0.3, 2.0.4, 2.1.1, 2.1.3, 3.0.1 e 3.1.3). Pacote fora da lista de populares é condenado inteiro, e a base local faz o mesmo com `ngx-toastr` e `ngx-bootstrap`. Corrigido na PR #12.

### 2026-12-24 — Etapa 2, parte 3: proteções da sessão e scripts (PR #10)

Entregue: `SessionStart`, `PostToolUse`, plano de scripts por versão do npm, uv sem corte no `uv.lock`, atualização de projeto conferida e ADR-0020.

Evidência (macOS, Node 22.23.2, Claude Code 2.1.326):

- `pnpm lint` e `pnpm typecheck` sem erros; `pnpm test` com 770 testes passando; `pnpm benchmark` com 40 de 40; `pnpm smoke:plugin` sem falhas.
- Ao vivo (`claude -p --plugin-dir`, npm 12.2): a primeira sessão mostra a linha de confirmação e a segunda não mostra nada; `npm install esbuild` termina com o binário nativo no lugar; `npm run build` continua rodando o `prebuild`; as variáveis da sessão chegam ao Bash.
- Efeitos colaterais medidos antes de decidir (ADR-0020): `npm_config_ignore_scripts` pula `prebuild` no npm 10, 11 e 12; `UV_EXCLUDE_NEWER` é gravado no `uv.lock`.
- Hook com npm 10.9.11 e 11.21.3: projetos Vite e Next.js passam direto; `core-js`, com script fora da lista, pede `--ignore-scripts` e passa na segunda vez.
- uv: `boto3`, `fastapi` e `openai` tinham versão com menos de 3 dias; o hook indicou a anterior.

Não verificado: ferramenta PowerShell no Windows com as variáveis da sessão.

### 2026-12-24 — Etapa 2, parte 2: hook do Claude Code (PR #9)

Entregue:

- `packages/hooks`: `preToolUse` (entrada e saída do Claude Code, falha fechada, prazo de 100 s), leitura do projeto (package.json, workspaces, lockfiles, requirements, pyproject, uv.lock, PEP 723), registry privado, autoproteção no shell e nas edições, mensagens por motivo.
- `plugins/claude-code`: `hooks.json`, lançadores com filtro para máquina sem Node, `pnpm build:plugin` e `pnpm smoke:plugin`.
- ADR-0019 (prazos).

Evidência (macOS, Node 22.23.2, npm 12.2, pip 26.2, uv 0.14):

- `pnpm lint` e `pnpm typecheck` sem erros; `pnpm test` com 757 testes passando; `pnpm benchmark` com 40 de 40; `pnpm smoke:plugin` com 6 de 6. Os 12 casos de comando passam de ponta a ponta, com e sem rede.
- Plugin aberto no Claude Code (`claude -p --plugin-dir`): `npm install vd-pacote-inexistente-123` bloqueado e explicado em uma frase; `npm install is-odd` instalou sem nenhuma mensagem; `Write` de `.npmrc` com `registry=` bloqueado.
- Hook contra os registries reais, com cache vazio: Next.js sem lockfile (cerca de 450 pacotes) liberado em 11 a 15 s, 4 de 4 vezes; Vite + React em 7 s; FastAPI e Django por pip em 4 s. Repetir `npm install` sem mudança: 0,07 s. `ls`: 0,05 s.
- Medição local com 7.034 comandos reais de agentes desta máquina: 28 negados (0,4%), 190 com instalação, 6.816 em silêncio, 2 ms no pior caso.

Problemas que só o teste com projeto real mostrou, corrigidos: a API de downloads do npm respondia 429 a 400 de 877 pedidos e bloqueava o projeto inteiro; o cache chegou a 537 MB (agora 18 MB para os mesmos projetos); o npm 12.2 recusa, com `--package-lock-only`, o tarball de `@tailwindcss/oxide-wasm32-wasi`, do próprio registry; uma única resposta lenta negava a árvore toda. Na releitura do código apareceu também o lockfile adulterado, que passava.

O `smoke:plugin` no Windows do CI mostrou que o Windows PowerShell 5.1 acrescenta um BOM ao JSON e todo comando de PowerShell seria negado; corrigido e coberto por teste. PowerShell e Git Bash só foram verificados assim, no CI, e não numa sessão do Claude Code no Windows.

### 2026-12-24 — Etapa 2, parte 1: leitor de comandos (PR #8)

Entregue:

- `packages/hooks`: leitores de bash, PowerShell e `cmd /c` que produzem a mesma árvore, e a leitura de npm, npx, pip, uv e uvx. Sem dependência de terceiros.
- Negações com código e motivo (`DenialReason`), para a mensagem ensinar o agente a reescrever o comando.
- Os 12 casos de comando do benchmark: 9 conferidos por inteiro no leitor; nos 3 que dependem do core, o teste confere que o pedido certo chega a ele. O veredito de ponta a ponta entra com o adaptador.

Evidência:

- `pnpm lint` sem erros, `pnpm typecheck` sem erros, `pnpm test` com 640 testes passando em 22 arquivos, `pnpm benchmark` com 40 de 40.
- Medição local com 6.960 comandos Bash reais de agentes desta máquina: 20 negados, 175 com instalação, 6.765 em silêncio, 1,4 ms no pior caso. Os comandos não foram gravados no repositório. A primeira rodada tinha 89 negados: a maioria era Python que só editava texto com "npm install", corrigido e coberto por teste.

### 2026-12-23 — Etapa 1, parte 4: CLI e benchmark; etapa 1 concluída (PR #7)

Entregue:

- `packages/cli`: `vibe-dome check <npm|pypi> <pacote...>` e `vibe-dome scan`, com `--json`, `--offline`, `--no-tree`, `--cwd`, `--tool pip|uv` e `--python`. Saída 0 (liberado), 1 (bloqueado) ou 2 (erro de uso ou interno). Mensagens em português, sem jargão, montadas dos códigos e evidências do core; o caminho na árvore aparece como "Entrou como dependência de...". Inglês fica para a etapa 3.
- `core/src/spec.ts`: leitura do pedido como se escreve no comando (`axios@^1`, `@types/node@22`, alias `x@npm:y`, `github:a/b`, `requests>=2.31`, `flask[async]==3.1`, `x @ https://...`). Pedido que não dá para ler é erro; o hook vai usar o mesmo leitor.
- `pnpm benchmark` (`benchmark/scripts/run.ts`): tabela dos casos de pacote, com e sem rede, com o tempo de cada um.
- A CLI enxerga o core sem build no typecheck (condição de exportação `source`) e nos testes (alias do Vitest); o build e a execução usam o `dist`.

Bug achado no teste real e corrigido: no PyPI, o nó da árvore virava pedido com a versão crua (`2.34.2`), que a PEP 440 não aceita como versão exata, e todo pacote Python com dependências caía em `UNVERIFIABLE`. Os cenários de árvore do benchmark eram só npm. Agora o pedido é `==2.34.2`, e há teste com nó PyPI.

CLI contra os registries reais (pasta vazia; só metadados; árvore resolvida pelo npm 12.2, pelo pip 26.2 e pelo uv 0.14):

| Comando | Saída | Resultado |
|---|---|---|
| `check npm axios` | 0 | Liberado: 27 pacotes verificados |
| `check npm axxios` | 1 | parece uma imitação de `axios`; sugere `axios` |
| `check npm axios@1.14.1` | 1 | malware (MAL-2026-2307 e a lista local) e versão retirada |
| `check npm @types/nod` | 1 | não existe; sugere `@types/node` |
| `check npm esbuild` | 0 | 28 pacotes; o script do `esbuild@0.28.2` roda pela allowlist |
| `check pypi cv2` | 1 | nome de import; sugere `opencv-python` |
| `check pypi requests` (pip) | 0 | 6 pacotes, 1,7 s |
| `check pypi requests flask --tool uv` | 0 | 14 pacotes, 1,7 s |
| `check npm axios --offline` | 0 | liberado pela lista local |
| `check npm axios@1.22.0 --offline` | 1 | versão exata sem rede não é verificável (ADR-0012) |
| `scan` (lockfile real de 57 pacotes e `urllib3==1.26.4`) | 0 | nenhum malware; 22 vulnerabilidades comuns do urllib3 informadas, sem bloquear; 2,3 s |

Verificação:

```
$ pnpm lint
Checked 119 files in 61ms. No fixes applied.
$ pnpm typecheck
benchmark typecheck: Done
packages/core typecheck: Done
packages/cli typecheck: Done
$ pnpm test
 Test Files  18 passed (18)
      Tests  324 passed (324)
$ pnpm benchmark
40 de 40 acertos (20 casos de pacote, com e sem rede).
```

### 2026-12-23 — Etapa 1, parte 3: árvore, check e scan no core (PR #6)

Entregue:

- `tree/npm.ts`: resolução com `npm install --package-lock-only --ignore-scripts --before --registry` em pasta temporária e leitura do package-lock (versões 2 e 3; a 1 só para o incremental), com o caminho mais curto pela resolução de `node_modules`. Workspaces e `link` não viram nó; git, URL e registry não autorizado viram `UNTRUSTED_SOURCE`.
- `tree/python.ts`: `pip --isolated install --dry-run --report --only-binary :all:` com `--uploaded-prior-to` quando o pip tem a opção, ou `uv pip compile --only-binary :all: --exclude-newer --no-config`; leitura do relatório do pip e da saída do uv, com o grafo pelas `Requires-Dist` e pelas anotações `# via`.
- Pedidos validados e escritos em arquivo (package.json, requirements), nunca na linha de comando. `process.ts` não usa shell, exceto o `npm.cmd` no Windows, com os argumentos conferidos.
- `clients/osv.ts`: `queryBatch` (`/v1/querybatch`, até 1.000 por requisição) com o detalhe de cada id que não é `MAL-` (`/v1/vulns/{id}`), porque malware também aparece como GHSA com alias `MAL-` ou `CWE-506`. `Engine.prefetchOsv` guarda o lote, e `evaluate` o usa.
- `check.ts`: pacotes pedidos primeiro; se todos passam e há rede, a árvore, só nos nós novos (incremental), com prazo de 60 s. Devolve também o plano de scripts.
- `scan.ts` (ADR-0015) e `project.ts` (package-lock, uv.lock, requirements.txt).
- Allowlist de scripts (ADR-0013): `npm rebuild <nome>@<versão>` só nos pacotes da lista, depois do install. Os scripts foram conferidos no registry: esbuild 0.28.2 e `@prisma/engines` 7.10.1 têm `postinstall`; prisma e `@prisma/client` só na linha 6.x; husky 9.1.7 não tem script e saiu da lista.
- Benchmark: `src/fake-fetch.ts`, `src/scenarios.ts` e `src/harness.ts`; `test/run.test.ts` roda os 20 casos de pacote pelo `check`, com e sem rede. Saídas reais de árvore em `benchmark/trees/` (`scripts/record-trees.ts`).
- Teste de arquitetura: o core só importa `node:` e o próprio `src`, e não menciona agente nem hook.

Conferido antes de implementar (ADR-0014): npm 12.2, pip 26.2 e uv 0.14 têm as opções usadas. Com o cache do npm vazio, a resolução do axios só buscou packuments (nenhum `.tgz` no cache) e não criou `node_modules`; o relatório do pip não instalou nada no venv. Com o corte, o npm resolveu o axios 1.22.0, a mesma versão do motor.

Verificação:

```
$ pnpm lint
Checked 110 files in 18ms. No fixes applied.
$ pnpm typecheck
benchmark typecheck: Done
packages/core typecheck: Done
packages/cli typecheck: Done
$ pnpm test
 Test Files  16 passed (16)
      Tests  273 passed (273)
```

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
