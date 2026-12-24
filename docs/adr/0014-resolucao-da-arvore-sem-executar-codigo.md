# ADR-0014: Resolução da árvore sem executar código

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

As regras valem para a árvore inteira (SPEC, "Regras"). Escrever um resolvedor próprio para npm e PyPI seria grande e erraria nos detalhes de cada gerenciador. A SPEC manda usar o próprio gerenciador, sem executar código de pacote, e confirmar as opções na documentação antes de implementar.

Opções conferidas nas versões instaladas em 23/12/2026: npm 12.2 (`--package-lock-only`, `--ignore-scripts`, `--before`), pip 26.2 (`--dry-run`, `--report`, `--only-binary`, `--uploaded-prior-to`, `--isolated`) e uv 0.14 (`pip compile`, `--only-binary`, `--exclude-newer`, `--default-index`, `--no-config`). Com o cache do npm vazio, a resolução do axios não baixou nenhum tarball, só packuments, e não criou `node_modules`.

## Decisão

- **Ordem:** primeiro os pacotes pedidos, pelo motor. Se algum é negado, ou se não há rede, a árvore nem é resolvida (sem rede vale o ADR-0012).
- **npm:** `npm install --package-lock-only --ignore-scripts --before=<data> --registry=https://registry.npmjs.org/` numa pasta temporária. Entram o `package.json` do projeto (sem dependências `file:`, `link:` e `workspace:`, que só existem na pasta dele) e o `package-lock.json`, para a resolução mudar o mínimo, como o install real. O `.npmrc` do projeto não é copiado: registry privado não é coberto no MVP, e a resolução que falhar vira `UNVERIFIABLE`.
- **pip:** `pip --isolated install --dry-run --report --only-binary :all: --index-url https://pypi.org/simple` com o pip do usuário (a resolução depende da plataforma e da versão do Python). O `--isolated` ignora variáveis e configuração do usuário, como um `PIP_EXTRA_INDEX_URL` que abriria espaço para dependency confusion. O corte usa `--uploaded-prior-to` quando o `--help` do pip instalado tem a opção; sem ela, a versão recente é barrada por `FRESH_VERSION`.
- **uv:** `uv pip compile --only-binary :all: --exclude-newer <data> --default-index https://pypi.org/simple --no-config`.
- **Pedido nunca vai para a linha de comando.** Nomes e faixas vão para o `package.json` ou para o arquivo de requisitos temporário, e são validados antes: no npm, faixa sem `:` nem `/` (que abririam git, arquivo ou alias); no PyPI, sem quebra de linha, `@` ou `;`. No Windows, `npm` é um `.cmd` que o Node só executa com shell; os argumentos são só opções fixas e caminhos temporários, conferidos por uma lista de caracteres permitidos.
- **Incremental:** no npm, as chaves `nome@versão` do lockfile do projeto (versões 1 a 3); no pip, o próprio `--dry-run`, que informa só o que mudaria no ambiente; no uv, o `uv.lock`.
- **Avaliação dos nós novos:** cada nó vira um pedido de versão exata, com o caminho mais curto até ele. O OSV é consultado em lote (`/v1/querybatch`) antes, e o motor usa esse resultado. Nó de git, URL ou registry não autorizado vira `UNTRUSTED_SOURCE`. Prazo da resolução: 60 segundos (`treeTimeoutMs`); estourar, ou o gerenciador falhar, vira `UNVERIFIABLE`.

## Alternativas consideradas

- **Resolvedor próprio:** grande, frágil e divergente do gerenciador que de fato instala.
- **Passar os pedidos na linha de comando:** no Windows passaria pelo shell, e uma faixa como `>=1 <2` tem caracteres especiais para o `cmd`.
- **Copiar o `.npmrc` do projeto:** levaria tokens de registry privado para a pasta temporária, para um caso que o MVP não cobre.

## Consequências

- A árvore avaliada é a mesma que o gerenciador instalaria, com o mesmo corte de data.
- Projeto com workspaces ou dependências locais pode falhar na resolução e ser negado com `UNVERIFIABLE`. Meça no benchmark da etapa 3 com projetos reais.
- O tempo da decisão passa a incluir o do gerenciador. A meta da SPEC (menos de 2 segundos com cache quente num projeto de 800 dependências) é medida na etapa 3.
