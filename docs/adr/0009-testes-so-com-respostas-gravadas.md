# ADR-0009: Testes só com respostas gravadas dos registries

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

Para testar o bloqueio de malware é preciso falar de pacotes maliciosos reais. Baixá-los ou instalá-los, mesmo num ambiente isolado, é exatamente o risco que o projeto combate. Testes que acessam a rede também ficam instáveis e mudam quando o registry muda.

## Decisão

A suíte nunca acessa a rede. As respostas de npm, PyPI e OSV são gravadas como fixtures em `benchmark/fixtures/`, por um script que consulta só metadados (packument, downloads, Simple API, consultas ao OSV) e nunca baixa tarball nem wheel. Casos sintéticos cobrem o que não existe no mundo real. Todo falso positivo ou bypass encontrado vira caso de teste antes da correção.

## Alternativas consideradas

- Testes contra os registries reais: instáveis e não reproduzíveis.
- Instalar pacotes maliciosos num contêiner para teste: proibido pela regra 6.

## Consequências

As fixtures envelhecem: os fatos da tabela de casos são datados e o script de gravação pode ser rodado de novo para conferi-los. As fixtures guardam só os campos que as regras usam, para não versionar megabytes de packument.
