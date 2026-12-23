# ADR-0012: Sem rede, a decisão olha o pacote pedido pela base local

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

A SPEC pede um resultado esperado offline para cada caso. Sem rede não há como resolver a árvore nem consultar idade, downloads ou o OSV. Guardar todas as versões maduras de milhares de pacotes populares deixaria a base enorme.

## Decisão

Sem rede, o core decide só pelo pacote pedido e pela base local:

- Malicioso na base (inteiro, ou a versão pedida): `KNOWN_MALWARE`.
- `IMPORT_NAME` e `LOOKALIKE` pelas listas locais.
- Popular e fora da lista de maliciosos, sem versão exata: liberado, com `offline: true` no veredito.
- Popular com versão exata pedida (`axios@1.14.1`, `requests==2.31.0`): `UNVERIFIABLE`. Sem rede não há como conferir a idade da versão, e o ataque típico a um popular, a conta sequestrada, publica justamente uma versão nova que a lista ainda não conhece.
- Qualquer outro pacote: `UNVERIFIABLE`.

As dependências indiretas não são verificadas offline.

## Alternativas consideradas

- Guardar as versões maduras de cada popular: dezenas de megabytes, sem ganho prático.
- Negar tudo offline: falso positivo garantido para quem está sem rede por um instante.

## Consequências

O risco é pequeno, porque sem rede o gerenciador também não baixa pacote novo: só instala o que já está no cache local. A SPEC passa a dizer "Libera, se for popular e não estiver na lista de maliciosos" na coluna offline.
