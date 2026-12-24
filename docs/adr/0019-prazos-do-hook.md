# ADR-0019: Prazo de 100 segundos por comando, com limite por etapa

- **Estado:** Aceito
- **Data:** 2026-12-24

## Contexto

A SPEC pedia 8 segundos por decisão. Isso vale para um pacote, mas o hook também decide `npm install` num projeto sem lockfile, em que o npm resolve centenas de pacotes e cada um é conferido. Medido em 24/12/2026, com cache vazio, num projeto Next.js de cerca de 450 pacotes: de 11 a 15 segundos. Com 8 segundos, um projeto novo comum seria bloqueado sempre.

No mesmo teste, três falhas de rede viravam bloqueio de projeto bom: limite de requisições da API de downloads do npm (429 em 400 de 877 pedidos), respostas lentas isoladas e a recusa do npm 12.2 ao tarball de um pacote do próprio registry.

## Decisão

- **100 segundos** para o comando inteiro, dentro do hook. O `timeout` no `hooks.json` é de 120 segundos, para a resposta sair com explicação antes de o Claude Code encerrar o processo.
- **60 segundos** para o gerenciador resolver a árvore.
- **15 segundos** por pacote e **6 segundos** por requisição, com uma segunda tentativa em falha de rede, 429 ou 5xx.
- Ao estourar qualquer um, `deny` (ADR-0004). Se a única causa é não ter dado para conferir, a mensagem manda repetir o comando, e não trocar de pacote.
- Downloads só são consultados quando mudam a decisão: pacote com menos de 30 dias ou nome parecido com o de um popular que não seja estabelecido.
- Projeto aprovado fica marcado em `~/.vibe-dome/verified` por 24 horas, pelo conteúdo do manifesto e do lockfile. Repetir `npm install` ou `uv run` sem mudança não consulta nada.

## Alternativas consideradas

- **Manter 8 segundos e negar o resto:** bloqueia o primeiro `npm install` de quase todo projeto novo.
- **Conferir só as dependências diretas quando demorar:** deixaria passar malware em dependência indireta, justamente quando a árvore é grande.

## Consequências

O primeiro `npm install` de um projeto sem lockfile demora alguns segundos a mais. A meta da SPEC (menos de 2 segundos com cache quente num projeto de 800 dependências) continua e será medida no benchmark da etapa 3.
