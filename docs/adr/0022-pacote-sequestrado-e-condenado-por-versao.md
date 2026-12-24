# ADR-0022: Pacote legítimo que foi sequestrado é condenado por versão

- **Estado:** Aceito
- **Data:** 2026-12-24
- **Ajusta:** ADR-0011 e ADR-0015

## Contexto

Pacote fora da lista de populares com qualquer registro de malware era condenado inteiro. Isso serve para o pacote criado para atacar, mas não para o pacote legítimo que teve a conta do autor invadida. O `coa@2.0.2` era negado por causa das versões 2.0.3 em diante, e `ngx-toastr`, `ngx-bootstrap` e `@asyncapi/cli` eram negados em qualquer versão. No lockfile, um deles bastava para negar todo `npm install` do projeto, e nem o `allow` liberava.

## Decisão

Pacote **estabelecido** (365 dias e 5 versões, o mesmo critério do `LOOKALIKE`) passa a ser tratado como os populares: só a versão que o OSV acusa é negada. Vale no `check`, no `scan` e no lockfile lido pelo hook.

A base local não guarda versões dos não populares, então para eles a condenação da base só cai quando o registry confirma que o pacote é estabelecido e o OSV responde que a versão está limpa. Sem rede, sem resposta ou sem saber a versão, a condenação continua.

## Alternativas consideradas

- **Guardar as versões de todos os registros na base:** o registro não diz se o pacote é legítimo ou foi criado para atacar, e o segundo publicaria uma versão nova para escapar.
- **Aumentar a lista de populares:** só empurra o problema para o próximo pacote.

## Consequências

- Medido em 24/12/2026, com uma amostra de 1.500 nomes condenados inteiros em cada base: 10 passaram a ser liberados no npm e 2 no PyPI, na versão atual.
- Pacote com história longa cujo próprio autor passou a atacar é negado só nas versões reportadas. O corte de 3 dias continua valendo para as novas.
- Sem rede, um projeto com um desses pacotes no lockfile continua negado.
