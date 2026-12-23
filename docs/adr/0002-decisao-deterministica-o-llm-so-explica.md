# ADR-0002: Decisão determinística; o LLM só explica

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

O agente de código é exatamente quem pode ser enganado: por um README com instruções, por um nome plausível ou pelo próprio pedido do usuário. Se a decisão de instalar dependesse de um modelo, uma injeção bem escrita bastaria para liberar um pacote malicioso.

## Decisão

Quem decide se um pacote pode ser instalado é código determinístico em `packages/core`, a partir de dados verificáveis (registry, OSV, base local) e de limites numéricos num único arquivo de configuração. O hook aplica a decisão. O agente vibe-dome só explica o bloqueio e sugere a alternativa; ele não tem como liberar nada.

## Alternativas consideradas

- Classificar o pacote com um LLM: não reproduzível, caro, lento e vulnerável a injeção.
- LLM como segunda opinião que pode liberar: reabre o mesmo caminho de ataque.

## Consequências

As regras precisam ser explícitas e testáveis, o que limita o que o vibe-dome detecta (código malicioso só no `import` depende de OSV, idade e reputação). Em troca, o comportamento é reproduzível, auditável e sobrevive a um agente enganado.
