# ADR-0005: MVP só com Claude Code, npm, pip e uv, e só o hook

- **Estado:** Aceito
- **Data:** 2026-12-23

## Contexto

O escopo completo (três agentes, seis gerenciadores, proxy, GitHub Action) é grande demais para validar a ideia. Antes de investir nele, é preciso saber se alguém instala e se os falsos positivos ficam perto de zero em projetos reais.

## Decisão

A versão 0.1 cobre só o Claude Code, como plugin; npm (`npm`, `npx`) no Node; pip e uv no Python; e só o hook, sem proxy. Depois de publicá-la, o projeto para e o humano decide se segue. O adaptador do Claude Code fica isolado em `packages/hooks` para que outros agentes entrem sem mexer no leitor nem no core.

## Alternativas consideradas

- Começar pelos três agentes: triplica a superfície de APIs que mudam antes de validar o produto.
- Começar pelo proxy: barreira mais forte, mas com configuração que contraria a regra de zero burocracia.
- Só npm: deixaria de fora o caso `cv2`/`sklearn` e o público de Python.

## Consequências

Instalações feitas por scripts, pelo terminal ou por outros agentes não são vistas no MVP; o README diz isso com clareza.
