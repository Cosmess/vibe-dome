# ADR-0018: Instalação por registry privado é negada no MVP

- **Estado:** Aceito
- **Data:** 2026-12-24

## Contexto

O core confere nomes e versões no npm e no PyPI públicos. Num projeto com `.npmrc` ou `pip.conf` apontando para outro registry, o pacote conferido e o instalado podem ser diferentes, e é assim que funciona o dependency confusion.

## Decisão

O humano decidiu negar. Se a instalação usaria um registry que não é o público, por configuração do projeto ou do usuário, o hook nega e explica que esse caso ainda não é coberto e que a pessoa pode rodar o comando no próprio terminal. É o mesmo tratamento dos gerenciadores não cobertos (ADR-0008).

Trocar o registry pelo comando (`--registry`, `PIP_INDEX_URL`, `npm config set registry`) já é negado pela autoproteção, mesmo que o endereço seja o público.

## Alternativas consideradas

- **Deixar passar com aviso:** confia no que o humano configurou, mas instala sem análise, e um `.npmrc` criado por outro caminho viraria contorno.
- **Conferir no registry privado:** exige ler tokens do usuário. Fica para depois do MVP.

## Consequências

Quem usa registry privado não instala pelo Claude Code com o vibe-dome ligado. A leitura dos arquivos de configuração entra com o adaptador do Claude Code.
