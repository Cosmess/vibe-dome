# ADR-0011: Base local de populares e maliciosos, versionada no repositório

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

`LOOKALIKE` precisa saber quais pacotes são populares, e o PyPI não tem API confiável de downloads. `KNOWN_MALWARE` precisa funcionar sem rede e sem depender de o OSV responder dentro do prazo. O modo offline precisa de uma fonte local para decidir.

## Decisão

O core embarca uma base em `packages/core/data/`, gerada por `packages/core/scripts/update-base.ts` e versionada:

- **Populares do npm:** os 5.000 primeiros de `wooorm/npm-high-impact` (MIT), com os downloads da última semana pela API oficial do npm.
- **Populares do PyPI:** os 15.000 de `hugovk/top-pypi-packages` (30 dias, BigQuery público do PyPI).
- **Maliciosos:** os nomes de `ossf/malicious-packages` (Apache-2.0), pasta `osv/malicious`, lidos da árvore do git sem baixar os registros. Pacote fora da lista de populares é marcado inteiro. Pacote popular só tem as versões afetadas, lidas do registro: um popular sequestrado não é condenado inteiro (`axios` 0.30.4 e 1.14.1).
- **Nomes de import:** `data/import-names.json`, curado à mão e conferido no PyPI.

Arquivos em texto ordenado, para que as atualizações gerem diferenças pequenas no git. A atualização é manual nesta etapa; um workflow agendado entra depois.

## Alternativas consideradas

- Baixar o `all.zip` do OSV por ecossistema: 225 MB só para o npm, com vulnerabilidades comuns misturadas.
- Consultar só a rede: sem resposta offline e com um ponto único de falha.
- Arquivo compactado: menor, mas cada atualização acrescentaria o arquivo inteiro ao histórico.

## Consequências

A base de maliciosos do npm tem cerca de 4,5 MB e é carregada só quando a regra precisa dela. A base envelhece: malware publicado depois da última atualização depende do OSV online. A lista do PyPI não declara licença; usamos só nomes e contagens públicas, com atribuição.
