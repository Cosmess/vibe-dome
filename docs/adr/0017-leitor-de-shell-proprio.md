# ADR-0017: Leitor de shell próprio

- **Estado:** Aceito
- **Data:** 2026-12-24

## Contexto

O hook recebe o texto do comando e precisa dizer o que ele instalaria. Expressão regular não resolve: `echo "npm install x"` não instala nada, e `bash -c 'cd web && npm i x'` instala. A escolha era entre um parser próprio e uma biblioteca, que seria a primeira dependência de runtime do projeto (regra 8).

## Decisão

O humano decidiu pelo leitor próprio, em `packages/hooks`, sem dependência.

- **Árvore, não regex.** Um leitor para bash (também sh e zsh), um para PowerShell e um mínimo para o texto de `cmd /c` produzem a mesma árvore de comandos. Cobrem aspas, encadeamento, pipes, subshell, heredoc, substituição de comando e estruturas de controle.
- **Nada é executado nem expandido.** O que só se sabe em execução (`$X`, `$(...)`) vira uma marca de "desconhecido" dentro da palavra. A exceção é a variável constante: atribuída uma única vez no texto, com valor fixo, e usada como palavra inteira ou começo de caminho (`UV=/opt/uv; $UV sync`).
- **Na dúvida se um trecho roda, o leitor supõe que roda.** Corpo de `if`, laço e função é lido como comando.
- **Três respostas:** nada a ver com instalação (silêncio), instalações para o core avaliar, ou negação.
- **Negar só quando parece instalação.** Erro de sintaxe, programa desconhecido e código embutido (`python -c`) só são negados se o texto também indicar uma instalação.
- **A negação ensina.** Cada `UNPARSEABLE` leva um motivo (`dynamic`, `unknown_cwd`, `unknown_flag`...). A mensagem usa o motivo para dizer ao agente como reescrever o comando, e o bloqueio se resolve sem a pessoa.
- **Flag desconhecida nega.** Sem saber se ela leva valor, não dá para saber o que é nome de pacote. As tabelas vêm do código do npm 12.2 e do `--help` do pip 26.2 e do uv 0.14.
- **Outros gerenciadores.** Pela razão do ADR-0008, `pipx`, `pipenv`, `pdm`, `rye`, `easy_install`, `pnpx` e a instalação do `deno` também são negados: seriam o mesmo contorno trivial.

## Alternativas consideradas

- **Biblioteca de parser de shell:** dependência de runtime nova num projeto que existe por causa de ataques a dependências, e uma biblioteca de bash não cobriria o PowerShell. Nenhuma foi avaliada em detalhe.
- **Expressões regulares:** erram nos dois sentidos, com falso positivo em texto e contorno por aspas.

## Consequências

- Medido em 24/12/2026 com 6.960 comandos Bash reais de agentes, da máquina do autor: 20 negados (0,3%), 175 lidos como instalação e 1,4 ms no pior caso. É uma máquina só, de quem desenvolve este projeto; a amostra não representa todos os usuários. Os comandos não entram no repositório.
- Essa medição corrigiu um falso positivo (scripts Python que só editavam texto com "npm install") e um furo (`$UV sync` passava sem ser visto). Os dois viraram teste.
- Ficam fora do alcance: script em arquivo (`bash setup.sh`), scripts do `package.json`, instalador remoto (`curl ... | sh`) e código que monta o comando em pedaços.
- Flag nova de um gerenciador é negada até entrar na tabela.
