# ADR-0006: Zero burocracia: instalar o plugin é o único passo

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

O público é o vibecoder, que não lê documentação nem edita arquivo de configuração. Uma ferramenta de segurança que exige `init`, conta ou ajuste manual não é usada.

## Decisão

Instalar o plugin no Claude Code é o único passo para estar protegido. As proteções que antes eram do `init` (scripts desligados, só wheels, corte de data) são aplicadas por um hook `SessionStart` só nas sessões do Claude, sem alterar `~/.npmrc` ou `pip.conf`. Se isso não for possível, o hook nega o comando sem as proteções e devolve o comando corrigido, que o agente refaz sozinho. Na primeira sessão, uma linha confirma que o domo está ativo, depois de ver o canary ser bloqueado. A CLI continua existindo, mas é opcional.

## Alternativas consideradas

- `init` obrigatório: mais um passo que o público pula.
- Alterar a configuração global do npm e do pip na instalação do plugin: invasivo e exigiria script de instalação, o que a regra 8 proíbe.

## Consequências

Depende de o `SessionStart` conseguir passar variáveis de ambiente para os comandos seguintes; isso precisa ser confirmado na documentação do Claude Code na etapa 2. Fora do Claude Code, as proteções só valem com o `init` opcional.
