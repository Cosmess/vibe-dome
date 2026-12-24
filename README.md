# vibe-dome

**Português** · [English](https://github.com/Cosmess/vibe-dome/blob/main/README.en.md) · [中文](https://github.com/Cosmess/vibe-dome/blob/main/README.zh-CN.md) · [Русский](https://github.com/Cosmess/vibe-dome/blob/main/README.ru.md)

**O domo de ferro dos vibecoders.**

Como um sistema antimísseis, o vibe-dome detecta e intercepta o pacote falso, malicioso ou inventado antes de ele cair no seu projeto. Você continua pedindo; a IA continua instalando; o que é ameaça é abatido no caminho.

Instale o plugin no Claude Code e pronto. Sem configuração, sem comando extra, sem ler documentação.

[![Licença: Apache-2.0](https://img.shields.io/badge/licen%C3%A7a-Apache--2.0-blue.svg)](https://github.com/Cosmess/vibe-dome/blob/main/LICENSE)

> **Status:** versão 0.1, a primeira. Funciona no Claude Code com npm, pip e uv; ainda não foi testada na ferramenta PowerShell do Windows. O andamento real, com evidências, fica em [`docs/progress.md`](https://github.com/Cosmess/vibe-dome/blob/main/docs/progress.md).

## O problema

Você pede ao agente "instala o axios" e digita `axxios`. Ou a própria IA inventa um nome que parece certo. O agente roda `npm install` sem hesitar, e um pacote falso com backdoor entra no seu projeto, com acesso aos seus arquivos, tokens e variáveis de ambiente.

Quem faz vibe coding aceita o que a IA instala sem ler. É exatamente esse o alvo de quem publica pacotes falsos.

## Como ele intercepta

```
Você: "instala o axxios"
Claude: npm install axxios
vibe-dome: Parei a instalação: `axxios` parece uma imitação de `axios`. Você quis dizer `axios`?
Você: "sim"
Claude: npm install axios   ✓
```

Quando está tudo bem, o vibe-dome fica em silêncio: a instalação segue sem aviso e sem pergunta. A primeira verificação levou até 13 segundos nos projetos que medimos; repetida, menos de 2.

| Ameaça | Exemplo | O que acontece |
|---|---|---|
| Imitação de pacote popular | `axxios` no lugar de `axios` | Bloqueia e sugere o certo |
| Malware conhecido | `axois` (`MAL-2025-15245`) | Bloqueia; nem exceção libera |
| Pacote que não existe | nome inventado pela IA | Bloqueia |
| Nome de import usado como pacote | `cv2`, `sklearn` | Bloqueia e sugere `opencv-python`, `scikit-learn` |
| Versão recém-sequestrada | `axios@1.14.1`, retirada do npm | Bloqueia; a resolução nunca escolhe versões com menos de 3 dias |
| Pacote recém-criado e pouco usado | publicado ontem | Bloqueia |
| Script de instalação | `postinstall`, `setup.py` | Scripts desligados nas sessões do Claude |
| Fonte não confiável | URL git, tarball, registry trocado | Bloqueia |

As regras valem para a árvore inteira de dependências, não só para o pacote pedido.

## Instalação

Exige o [Node](https://nodejs.org) 22.12 ou superior. Dentro do Claude Code:

```
/plugin marketplace add Cosmess/vibe-dome
/plugin install vibe-dome
```

É só isso. Abra o Claude Code de novo, e uma linha confirma que o domo está ativo. Para ver um bloqueio, peça ao Claude: "instale `@vibe-dome/canary`", o nosso pacote de teste. Para tirar, use `/plugin uninstall vibe-dome`.

## CLI no terminal (pelo código-fonte)

Ninguém precisa dela para estar protegido. Exige Node 22.12 ou superior e pnpm. A CLI consulta só metadados do npm, do PyPI e do OSV; nada é instalado.

```bash
git clone https://github.com/Cosmess/vibe-dome && cd vibe-dome
pnpm install --frozen-lockfile && pnpm build
node packages/cli/dist/bin.js check npm axxios      # imitação de axios: bloqueia
node packages/cli/dist/bin.js check pypi cv2        # nome de import: sugere opencv-python
node packages/cli/dist/bin.js scan --cwd ../meu-app # malware nas versões instaladas
node packages/cli/dist/bin.js doctor                # o plugin está instalado e bloqueando?
node packages/cli/dist/bin.js allow npm meu-pacote  # libera um pacote, numa versão; só você, no terminal
node packages/cli/dist/bin.js remove                # tira o plugin e apaga ~/.vibe-dome
```

`check` verifica o pacote e as dependências que entrariam com ele; `scan` procura malware conhecido nas versões que o projeto já tem (`package-lock.json`, `uv.lock` ou `requirements.txt`). Saída: `0` liberado, `1` bloqueado, `2` erro; `--json` imprime o resultado completo e `--offline` decide só pela lista local. As mensagens saem em português ou inglês, conforme o idioma do Claude Code ou do computador.

Para experimentar uma mudança no hook, monte o plugin e abra o Claude Code com ele:

```bash
pnpm build:plugin
claude --plugin-dir plugins/claude-code
```

O hook verifica e bloqueia, aplica o corte de 3 dias (npm e pip) e impede scripts de instalação desconhecidos. No uv, o corte de 3 dias vale para o pacote pedido, e não para as dependências dele.

## O que ele cobre na versão 0.1

| Item | Cobertura |
|---|---|
| Agente | Claude Code |
| Node | npm (`npm`, `npx`) |
| Python | pip e uv |
| Sistemas | Windows, macOS e Linux |

`pnpm`, `yarn`, `bun` e `poetry` ainda não são analisados. Para não virarem um atalho, o vibe-dome nega esses comandos no Claude Code e explica que você pode rodá-los no seu terminal.

## Princípios

- **Quem decide é código, não IA.** Nenhum modelo de linguagem decide se um pacote é seguro. Se o agente for enganado, o bloqueio continua ([ADR-0002](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0002-decisao-deterministica-o-llm-so-explica.md)).
- **Na dúvida, bloqueia.** Erro, timeout ou comando incompreensível resulta em bloqueio ([ADR-0004](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0004-falha-fechada-e-so-allow-ou-deny.md)).
- **Exceção só por humano.** O agente nunca libera um pacote bloqueado.
- **Bloquear pouco é requisito.** Cada falso positivo é medido e vira caso de teste.
- **Zero burocracia.** Instalar o plugin é o único passo ([ADR-0006](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0006-zero-burocracia-plugin-e-o-unico-passo.md)).
- **Sem telemetria.** Nada sai da sua máquina além das consultas aos registries e ao OSV.
- **Sem promessa de 100%.** O README e as mensagens dizem o que foi medido.

## Limites conhecidos

- Na versão 0.1, só instalações pedidas pelo Claude Code são vistas. Instalações feitas por scripts (`bash setup.sh`), pelo terminal ou por outros agentes passam direto. Um proxy local está planejado para depois.
- Código malicioso que só roda no `import` depende de estar reportado no OSV, ou de o pacote ser novo e pouco usado, para ser barrado.
- Um pacote falso, antigo e de nome original pode passar.
- Lovable, Bolt e Replit instalam no servidor deles, fora do alcance do plugin.
- Um processo com acesso total à máquina consegue desligar o vibe-dome.

O [modelo de ameaças](https://github.com/Cosmess/vibe-dome/blob/main/docs/threat-model.md) detalha cada caminho, o controle e o risco que sobra.

## Roadmap

| Etapa | Conteúdo |
|---|---|
| 0 | Fundação: monorepo, CI, modelo de ameaças, casos de teste |
| 1 | Núcleo das regras e CLI (`check`, `scan`) |
| 2 | Hook do Claude Code e autoproteção |
| 3 | Plugin e **versão 0.1** |
| Depois | pnpm, yarn, bun e poetry; Codex, Copilot e Cursor; proxy local; GitHub Action; benchmark público |

Detalhes no [`ROADMAP.md`](https://github.com/Cosmess/vibe-dome/blob/main/ROADMAP.md).

## Documentação

- [Especificação](https://github.com/Cosmess/vibe-dome/blob/main/docs/SPEC.md)
- [Arquitetura](https://github.com/Cosmess/vibe-dome/blob/main/docs/architecture.md)
- [Modelo de ameaças](https://github.com/Cosmess/vibe-dome/blob/main/docs/threat-model.md)
- [Decisões de arquitetura (ADRs)](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/README.md)
- [Progresso](https://github.com/Cosmess/vibe-dome/blob/main/docs/progress.md)

## Contribuindo

Leia o [`CONTRIBUTING.md`](https://github.com/Cosmess/vibe-dome/blob/main/CONTRIBUTING.md). Achou um pacote falso que passou ou um pacote legítimo bloqueado? Abra uma issue: todo bypass e todo falso positivo vira caso de teste. Vulnerabilidades no próprio vibe-dome vão em privado, pelo [`SECURITY.md`](https://github.com/Cosmess/vibe-dome/blob/main/SECURITY.md).

## Licença

[Apache-2.0](https://github.com/Cosmess/vibe-dome/blob/main/LICENSE). Copyright 2026 Cosme Sousa e colaboradores.
