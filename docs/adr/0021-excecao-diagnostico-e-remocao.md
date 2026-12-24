# ADR-0021: Exceção por versão, diagnóstico com prova e `init` adiado

- **Estado:** Aceito
- **Data:** 2026-12-24
- **Ajusta:** ADR-0006

## Contexto

Faltavam os comandos que são da pessoa: abrir exceção, conferir a proteção e desfazer a instalação. Uma exceção larga demais vira porta para malware; um diagnóstico otimista demais dá falsa segurança.

## Decisão

**`allow <npm|pypi> <pacote>`**

- Vale para um pacote numa versão exata, com motivo, em `~/.vibe-dome/exceptions.json`. Outra versão volta a ser bloqueada.
- Libera só suspeita sobre a identidade do pacote, que uma pessoa consegue conferir: `LOOKALIKE`, `IMPORT_NAME` e `NEW_PACKAGE`. As outras regras, inclusive malware, continuam valendo a cada instalação, para o pacote e para as dependências dele.
- Não libera malware, versão com menos de 3 dias, código-fonte sem wheel, origem fora do registry nem o que não deu para verificar. Quem quiser mesmo instala no próprio terminal, onde o vibe-dome não atua.
- Exige terminal interativo, recusa rodar com `CLAUDECODE` definida (o Claude Code a define nos comandos dele) e pede o nome do pacote digitado. O hook também nega `allow` e `remove` dentro de `expect`, `script`, `tmux`, `osascript` e código em linha.
- Sem rede, ou com o arquivo ilegível, nenhuma exceção vale.

**`doctor`** só diz "Protegido" se tudo isto for verdade: Node e Claude Code nas versões mínimas, plugin instalado e ligado, hooks não desligados na configuração, o hook instalado negando `@vibe-dome/canary` e pelo menos uma sessão em que o Claude Code chamou o `SessionStart`. Negar por outro motivo não conta.

**`@vibe-dome/canary`** é negado por código próprio, `CANARY`, com ou sem rede. Pedir ao Claude para instalá-lo é o teste mais simples para quem não usa terminal.

**`remove`** desinstala o plugin pelo `claude plugin uninstall` e apaga `~/.vibe-dome`. Não há configuração a restaurar, porque o vibe-dome não altera arquivos globais.

**`init` fica para depois do MVP.** Aplicar as proteções em `~/.npmrc`, `pip.conf` e `uv.toml` globais teria, fora do Claude, os efeitos colaterais medidos no ADR-0020 (`prebuild` pulado, corte gravado no `uv.lock`), e o plugin não precisa dele.

## Alternativas consideradas

- **Exceção para o nome, em qualquer versão:** um pacote liberado e depois sequestrado passaria.
- **`allow` para qualquer bloqueio menos malware:** liberar uma versão recente não funcionaria, porque o corte da sessão continua recusando a instalação.
- **`doctor` com uma sessão real (`claude -p`):** é a prova mais forte, mas gasta uso da conta da pessoa sem ela pedir.

## Consequências

- O `doctor` prova que o hook bloqueia e que o Claude Code já o chamou, não que ele o chamará no próximo comando.
- Para desfazer uma exceção só, a pessoa edita o arquivo; o `remove` apaga todas.
- Processo que simula um terminal por um caminho que o leitor não vê (um script em arquivo) ainda consegue rodar o `allow`. Risco aceito, igual ao de A9 no modelo de ameaças.
