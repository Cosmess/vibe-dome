# ADR-0024: Textos em português e inglês, com o idioma detectado

- **Estado:** Aceito
- **Data:** 2026-12-24

## Contexto

A SPEC pede mensagens em português e inglês. Não pode haver pergunta nem configuração (ADR-0006). O Node não basta para saber o idioma: num Mac em português, `Intl` responde `en-US` e `LANG` costuma ser `C.UTF-8`.

## Decisão

- Português para quem usa português; inglês para todos os outros.
- O idioma sai da primeira fonte que responder: `language` no `settings.json` do Claude Code, `LC_ALL`, `LC_MESSAGES` ou `LANG` (sem contar `C` e `POSIX`), e o sistema (`AppleLanguages` no macOS, `Intl` nos outros).
- O `SessionStart` detecta e grava em `~/.vibe-dome/language`. Os outros hooks só leem o arquivo; a CLI detecta a cada uso.
- Os dois textos ficam lado a lado no código, em `t(pt, en)`, sem biblioteca de tradução.
- As mensagens em inglês mandam o agente falar com a pessoa no idioma dela, que pode ser um terceiro.
- O detalhe técnico de um erro de leitura (`unterminated single quote`) fica só em inglês, assim como a negação dos lançadores quando falta o Node: quem lê é o agente. O aviso de Node antigo no começo da sessão, que a pessoa lê, sai nos dois idiomas.

## Alternativas consideradas

- **Só inglês, com o agente traduzindo:** o aviso da primeira sessão e a CLI chegam à pessoa sem passar pelo agente.
- **Arquivos de tradução por idioma:** mais fácil para muitos idiomas, mas os textos se separam do código e um muda sem o outro.

## Consequências

- Mudar o idioma do sistema vale a partir da próxima sessão do Claude Code.
- `language` no `settings.json` de um projeto não é lido, só o da pessoa.
- Um terceiro idioma pede rever `t(pt, en)`.
