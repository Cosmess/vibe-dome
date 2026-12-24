# Changelog

Todas as mudanças relevantes deste projeto ficam aqui. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto adota o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Corrigido

- A instalação pela tela `/plugin` não exige mais uma chave SSH no GitHub.

## [0.1.0] - 2026-12-24

Primeira versão: plugin do Claude Code para npm, pip e uv. Não testada na ferramenta PowerShell do Windows.

### Adicionado

- Especificação 1.0, roadmap, arquitetura, modelo de ameaças e ADRs 0001 a 0010.
- README em português, inglês, chinês e russo, e arquivos de comunidade.
- Monorepo pnpm com TypeScript, Vitest e Biome, e CI em Ubuntu, macOS e Windows.
- Fixtures de npm, PyPI e OSV gravadas só com metadados, e 32 casos de benchmark com resultado esperado online e offline.
- Contrato do core, limites, base local de populares e maliciosos e as regras `LOOKALIKE` e `IMPORT_NAME`.
- Clientes de npm, PyPI e OSV com cache e prazo, faixas de versão do npm e da PEP 440, as demais regras e o motor de decisão com modo offline.
- Resolução da árvore com npm, pip e uv sem executar código, análise incremental, OSV em lote, `check` e `scan` no core e allowlist de scripts do npm.
- CLI `vibe-dome check` e `vibe-dome scan`, com mensagens em português, `--json` e `--offline`; leitura de pedidos como `axios@^1`, `requests>=2` e `x @ url`; `pnpm benchmark`.
- Leitor de comandos de bash, PowerShell e `cmd /c` em `packages/hooks`: reconhece instalações de npm, pip e uv, nega gerenciadores não cobertos, troca de registry e comandos que não dá para ler com certeza (ADR-0016 a 0018).
- Hook `PreToolUse` do Claude Code: verifica o pacote, a árvore, o projeto, os arquivos de requisitos e os scripts PEP 723 antes de instalar, com mensagem que diz ao agente o que fazer; autoproteção também nas edições de arquivo; negação de registry privado (ADR-0019).
- Plugin em `plugins/claude-code`, montado por `pnpm build:plugin` e testado por `pnpm smoke:plugin`.
- Hook `SessionStart`: só wheels e corte de 3 dias (npm e pip) nas sessões do Claude, e uma linha na primeira sessão confirmando que o bloqueio funciona (ADR-0020).
- Scripts de instalação do npm: fora da allowlist não rodam; os da lista rodam depois da instalação. A lista ganhou `bcrypt`, `sqlite3`, `better-sqlite3`, `puppeteer` e `cypress`.
- `npm update`, `npm audit fix` e `uv sync --upgrade` conferem as versões novas, e não as do lockfile.
- `vibe-dome allow` libera um pacote bloqueado numa versão exata, `vibe-dome doctor` confere a proteção vendo um bloqueio acontecer e `vibe-dome remove` desinstala tudo (ADR-0021).
- `@vibe-dome/canary`, o pacote de teste, é sempre negado: pedir ao Claude para instalá-lo mostra se a proteção está ativa.
- Agente e skill do Claude Code, gerados de `agent/vibe-dome.md`: escolhem pacotes, explicam bloqueios e conferem a proteção. A CLI vai dentro do plugin.
- `marketplace.json`, com o plugin montado na branch `plugin` (ADR-0023).
- Mensagens em português e inglês, com o idioma detectado sem perguntar (ADR-0024).
- `pnpm benchmark:projects` cria projetos Next.js, Vite, FastAPI e Django pelos hooks do plugin e mede o tempo de decisão.

### Alterado

- Downloads do npm só são consultados quando mudam a decisão, e cada requisição tem uma segunda tentativa: projetos com centenas de pacotes não esbarram mais no limite da API.
- O cache em disco guarda só os campos usados e apaga o que passou de um dia.
- A árvore do npm repete a resolução quando o npm 12 recusa um tarball do próprio registry.
- Pacote legítimo que já foi sequestrado (`coa`, `ngx-toastr`) só é negado na versão infectada, e não mais inteiro (ADR-0022).

### Corrigido

- Pedir ao Claude para instalar `@vibe-dome/canary` mostra o bloqueio; antes, o agente podia consultar o nome e desistir.
- O README diz quanto tempo a verificação leva, no lugar de "sem atraso perceptível".

### Segurança

- Pacote do `package-lock.json` cujo endereço não é o do próprio nome e versão deixa de contar como vindo do registry.
- O agente não roda `vibe-dome allow` nem `remove` por dentro de `expect`, `script`, `tmux`, `osascript` ou código em linha, nem com `--cwd` antes do comando.
