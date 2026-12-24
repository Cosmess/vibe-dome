# ADR-0007: Corte de data no lugar de bloquear versões recentes

- **Estado:** Aceito, ajustado pelo [ADR-0020](0020-protecoes-da-sessao.md) no uv
- **Data:** 2026-12-23

## Contexto

Versões sequestradas costumam ser descobertas em horas ou dias. Bloquear toda versão com menos de 3 dias na árvore inteira, porém, travaria quase todo `install` em projetos reais, porque alguma dependência indireta sempre acabou de sair.

## Decisão

A resolução da árvore nunca escolhe versões com menos de 3 dias (npm `--before`, uv `exclude-newer`, opção equivalente do pip quando existir). `FRESH_VERSION` só bloqueia quando a versão recente é pedida explicitamente ou escapa do corte. Não se aplica quando a versão corrige uma falha listada no OSV. A análise é incremental em relação ao lockfile existente.

## Alternativas consideradas

- Bloquear toda versão recente: falsos positivos constantes.
- Não tratar versões recentes: deixa aberto o caso `axios@1.14.1`.

## Consequências

Os nomes e formatos das opções de cada gerenciador precisam ser conferidos na documentação antes de implementar; onde não houver idade relativa, o core calcula a data e sugere o comando com a data explícita.
