# Base local do core

Dados que o core usa sem rede ([ADR-0011](../../../docs/adr/0011-base-local-de-populares-e-maliciosos.md)). Gerados por `pnpm --filter @vibe-dome/core run update-base`, exceto `import-names.json`, que é curado à mão.

| Arquivo | Conteúdo | Fonte |
|---|---|---|
| `popular-npm.json` | 5.000 pacotes populares do npm e downloads da última semana (`null` para pacotes com escopo, que a API em lote não aceita) | Nomes: [wooorm/npm-high-impact](https://github.com/wooorm/npm-high-impact) (MIT). Downloads: [api.npmjs.org](https://github.com/npm/registry/blob/main/docs/download-counts.md) |
| `popular-pypi.json` | 15.000 pacotes populares do PyPI e downloads de 30 dias | [hugovk/top-pypi-packages](https://github.com/hugovk/top-pypi-packages), a partir do conjunto público do PyPI no BigQuery |
| `malicious-npm.txt`, `malicious-pypi.txt` | Pacotes maliciosos: o nome (pacote inteiro) ou o nome com as versões e faixas afetadas, para pacotes populares | [ossf/malicious-packages](https://github.com/ossf/malicious-packages) (Apache-2.0), pasta `osv/malicious`; o commit usado fica no cabeçalho |
| `import-names.json` | Nomes de import usados como nome de pacote no PyPI | Curado à mão, conferido no PyPI |

Faixas em `malicious-*.txt`: `[1.0.0,1.2.11)` vai de 1.0.0 (inclusive) até 1.2.11 (exclusive); `]` no fim inclui a última versão; `[2.0.0,)` não tem fim.

Ao regravar, confira na saída do script se algum pacote popular apareceu com registro do pacote inteiro: isso bloquearia um pacote legítimo para todo mundo e precisa ser investigado antes do commit.
