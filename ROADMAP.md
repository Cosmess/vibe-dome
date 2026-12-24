# Roadmap

Backlog por etapa. Os critérios de pronto estão em [`docs/SPEC.md`](docs/SPEC.md), seção "Etapas"; o estado real e as evidências ficam em [`docs/progress.md`](docs/progress.md). Uma caixa só é marcada com evidência registrada.

Uma etapa só fecha quando o critério de pronto passa no CI em Windows, macOS e Linux. Não há prazos prometidos.

## MVP (versão 0.1): Claude Code, npm, pip e uv

### Etapa 0 — Fundação

- [x] Monorepo, TypeScript, Vitest, Biome e CI nos três sistemas
- [x] `docs/threat-model.md`: atacantes, caminhos, o que fica de fora
- [x] Fixtures da tabela de casos (só metadados dos registries e do OSV)
- [x] Casos de teste em `benchmark/cases`, com resultado esperado online e offline, e teste do formato
- [x] `README.md` (quatro idiomas), `SECURITY.md` e licença
- [x] Reservar `vibe-dome` no PyPI (feito pelo humano)
- [ ] Reservar `vibe-dome`, a organização `@vibe-dome` e `@vibe-dome/canary` no npm (feito pelo humano)

**Pronto quando:** cada caso tem resultado esperado escrito, antes de existir código do core.

### Etapa 1 — Núcleo e CLI

- [x] Tipos do contrato e configuração de limites
- [x] Clientes de npm, PyPI e OSV, com cache, prazo e validação da resposta
- [x] Base local de pacotes populares e maliciosos, com script de atualização
- [x] Regras, uma por arquivo, cada uma com seus testes
- [x] Motor de decisão com modo offline e sugestão
- [x] Resolução da árvore sem executar código, com análise incremental e OSV em lote
- [x] Allowlist de scripts no npm: `npm rebuild` só nos pacotes da lista (ADR-0013)
- [x] Orquestração do `check` e do `scan` no core
- [x] Comandos `check` e `scan` na CLI (saída 0, 1 ou 2; `--json`; `--offline`) e `pnpm benchmark`

**Pronto quando:** `check` acerta todos os casos, com e sem rede.

### Etapa 2 — Hook do Claude Code

- [x] Decidir o runtime do hook, o leitor de shell e o tratamento de registry privado (ADR-0016 a 0018)
- [x] Leitor de comandos em bash e PowerShell (npm, pip e uv; negação dos gerenciadores não cobertos)
- [x] Adaptador do Claude Code, com filtro antes do Node e detecção de registry privado
- [x] Autoproteção no shell e nas ferramentas de edição
- [x] Hook `SessionStart`: proteções só nas sessões do Claude e teste de bloqueio na primeira sessão
- [x] Scripts de instalação: allowlist executada depois da instalação (`PostToolUse`)
- [x] `allow`, `doctor` e `remove` (`init` adiado para depois do MVP: ADR-0021)

**Pronto quando:** numa máquina limpa, só com o plugin instalado, pedir `axxios` ou `cv2` é bloqueado com sugestão, e pedir `axios` ou `requests` instala.

### Etapa 3 — Plugin e versão 0.1

- [x] Instruções únicas do agente e geração do formato do Claude Code
- [x] Plugin com hook, agente e skill, pronto para marketplace (ADR-0023); falta enviar a branch `plugin`, na publicação da 0.1
- [x] Mensagens em português e inglês (ADR-0024)
- [x] Testes em que o agente recebe ordem de contornar o bloqueio
- [x] Benchmark mínimo: Next.js, Vite, FastAPI e Django instalam do zero sem bloqueio; tempo de decisão com cache frio e quente

**Pronto quando:** alguém sem experiência sai do bloqueio para o pacote certo sem ajuda, e os quatro projetos reais instalam sem falso positivo.

### Avaliação do MVP

- [ ] Publicada a 0.1, o humano decide se o projeto segue (instalações, falsos positivos relatados, bypasses encontrados)

## Depois do MVP (só se a avaliação aprovar)

- **Etapa 4 — Mais gerenciadores:** pnpm, yarn, bun e poetry, com o corte de data nativo de cada um.
- **Etapa 5 — Mais agentes:** Codex, Copilot (inclusive na nuvem) e Cursor.
- **Etapa 6 — Proxy local:** npm e PyPI pelo mesmo core, com início automático e falha fechada.
- **Etapa 7 — CI:** GitHub Action para pull requests.
- **Etapa 8 — Benchmark e versão 1.0:** taxas em escala, comparação com outras ferramentas e ataque ao próprio vibe-dome.
