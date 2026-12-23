# ADR-0004: Falha fechada, e só allow ou deny

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

No Claude Code, erro ou timeout de um hook deixa o comando passar. Responder `ask` transfere a decisão para um humano que, neste público, aprova sem ler. O Codex, que entra depois do MVP, não suporta `ask` e deixa a instalação seguir.

## Decisão

Erro, timeout, resposta inválida de registry ou comando de instalação que o leitor não entende resultam em `deny`. O ponto de entrada do hook captura qualquer exceção e responde `deny`; o prazo interno é de 8 segundos, menor que o timeout configurado no Claude Code. O hook só responde `deny`; quando libera, não imprime nada, para não pular a confirmação normal da ferramenta. Nunca responde `ask`.

## Alternativas consideradas

- Falha aberta (deixar passar em caso de erro): transforma qualquer instabilidade de rede em bypass.
- Responder `ask` quando houver dúvida: o humano aprova sem ler e o Codex ignora.

## Consequências

Instabilidade vira bloqueio, o que custa adoção. Por isso a análise é incremental, com cache e base local, e o benchmark mede o tempo de decisão e os falsos positivos antes da 0.1.
