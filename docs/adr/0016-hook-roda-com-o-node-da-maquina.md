# ADR-0016: O hook roda com o Node da máquina

- **Estado:** Aceito
- **Data:** 2026-12-24

## Contexto

O hook precisa de um runtime. O instalador nativo do Claude Code não exige Node, e a documentação não garante `node` no PATH de quem o usa. Quem só faz Python pode não ter Node. Isso pesa contra a regra 10 da SPEC (zero burocracia).

A documentação de hooks do Claude Code, consultada em 24/12/2026, diz que um hook `command` que não consegue iniciar, sai com código diferente de 0 e 2 ou estoura o prazo deixa a ação passar, a menos que tenha `"onFailure": "block"` (Claude Code 2.1.295 ou superior).

## Decisão

O humano decidiu exigir Node 22.12 ou superior no MVP.

- O hook usa `"onFailure": "block"`: sem Node, a ação não passa.
- O `SessionStart` verifica o Node pelo shell, antes de precisar dele, e avisa em uma frase o que instalar.
- O executável único por sistema fica para depois da avaliação do MVP, se os relatos mostrarem que o Node afasta usuários.

## Alternativas consideradas

- **Executável único (Node SEA ou similar):** cumpre melhor a regra 10, mas pede um binário de dezenas de megabytes por sistema, assinatura no macOS e no Windows e um pipeline de release, antes de saber se alguém usa o projeto.
- **Escrever o hook em shell:** seriam duas versões (sh e PowerShell) de um leitor que precisa ser preciso.

## Consequências

- Quem não tem Node precisa instalá-lo uma vez.
- Sem Node, o hook das ferramentas de shell falha em todo comando, não só nas instalações, e com `onFailure: "block"` todos seriam negados. O adaptador precisa evitar isso com um filtro barato antes do Node; é a próxima entrega da etapa 2.
- Versão do Claude Code anterior à 2.1.295 ignora o `onFailure`. O `doctor` deve conferir a versão.
