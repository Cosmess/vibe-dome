# ADR-0020: Proteções da sessão sem mudar o projeto da pessoa

- **Estado:** Aceito
- **Data:** 2026-12-24
- **Ajusta:** ADR-0006, ADR-0007 e ADR-0013

## Contexto

O plano era o `SessionStart` definir, por variável de ambiente, scripts desligados, só wheels e corte de 3 dias em npm, pip e uv. O teste do canal funcionou: no Claude Code 2.1.326, o que o hook grava em `CLAUDE_ENV_FILE` chega aos comandos do Bash. Mas duas das variáveis têm efeito colateral, medido em 24/12/2026 com npm 10.9.11, 11.21.3 e 12.2.0 e uv 0.14.0:

- `npm_config_ignore_scripts=true` também pula `prebuild`, `postbuild` e `pretest` do projeto, sem avisar, nas três versões do npm.
- `UV_EXCLUDE_NEWER` é gravado no `uv.lock` (`[options] exclude-newer`), e quem usar o projeto fora do Claude passa a resolver o lock de novo.

Além disso, o npm 12 já bloqueia script de dependência por padrão (`allowScripts`). O 10 e o 11 rodam.

## Decisão

Variáveis da sessão, só atribuições simples, para também chegarem à ferramenta PowerShell:

| Variável | Efeito |
|---|---|
| `npm_config_before` | Corte de 3 dias. Não é definida se o `~/.npmrc` já tem `min-release-age` de 3 dias ou mais |
| `PIP_ONLY_BINARY=:all:` | Só wheels. Projeto local (`pip install -e .`) continua funcionando |
| `PIP_UPLOADED_PRIOR_TO` | Corte de 3 dias. Pip sem a opção ignora a variável (conferido no 24.0) |
| `UV_NO_BUILD=1` | Só wheels. Projeto local continua funcionando |

**Scripts do npm** são decididos por instalação:

- npm 12: o próprio npm bloqueia; nada a pedir.
- npm 10 e 11: se a árvore traz script fora da allowlist, o hook nega e pede o mesmo comando com `--ignore-scripts`. O agente refaz sozinho. Sem script, ou só com os da allowlist, passa direto.
- Terminada a instalação, o `PostToolUse` roda `npm rebuild <nome>@<versão>` para os da allowlist que ficaram sem script. A instalação terminou quando o npm regrava `node_modules/.package-lock.json`; por isso funciona também em segundo plano.
- `fsevents` entra na lista como script que não faz falta: o binário já vem pronto, e sem isso todo projeto Vite pediria `--ignore-scripts`.
- Liberar script por `npm approve-scripts` ou pelo `allowScripts` do `package.json` é decisão da pessoa; o agente é negado.

**uv sem corte na sessão:** o hook resolve o que o uv instalaria hoje. Pacote pedido com menos de 3 dias é negado, com a versão anterior sugerida, e o agente refaz sozinho. Dependência indireta recente passa se as outras regras aprovam (malware conhecido, nome parecido, pacote novo).

## Alternativas consideradas

- **Manter `ignore_scripts` por variável:** quebraria o build de quem usa `prebuild`, sem nenhuma mensagem.
- **Reescrever o comando com `updatedInput`:** o modo automático pode recusar comando alterado, e a pessoa veria um comando diferente do pedido.
- **Negar dependência indireta recente no uv:** pacotes como o `botocore` têm versão nova quase todo dia; bloquearia projetos comuns.

## Consequências

- No uv, uma dependência indireta sequestrada há menos de 3 dias e ainda não reportada ao OSV pode passar. Só wheels são instaladas, então nada roda na instalação, mas roda no `import`.
- Instalação feita por dentro de outro programa (`npx create-next-app`) recebe o corte de data e só wheels, mas no npm 10 e 11 os scripts rodam.
- No Windows, a ferramenta PowerShell só recebe as variáveis a partir do Claude Code 2.1.296, segundo a documentação; não foi testado.
