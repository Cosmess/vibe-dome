# Contribuindo

Obrigado pelo interesse. Antes de começar, leia a [especificação](docs/SPEC.md), a [arquitetura](docs/architecture.md) e o [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). O estado atual do projeto está em [`docs/progress.md`](docs/progress.md).

## Fluxo

1. Abra uma issue descrevendo a mudança, ou comente em uma existente. Mudanças grandes ou que alterem uma decisão exigem discussão prévia e um [ADR](docs/adr/README.md).
2. Crie uma branch a partir de `main`, com prefixo do tipo: `feat/...`, `fix/...`, `docs/...`, `test/...`, `chore/...`, `ci/...`.
3. Faça commits pequenos em [Conventional Commits](https://www.conventionalcommits.org/pt-br/), com descrição em português: `feat(core): adiciona regra LOOKALIKE`. O tipo e o escopo ficam em inglês.
4. Abra um pull request para `main` com descrição concisa: resumo, mudanças e como testar. Nunca commite direto em `main`.
5. Atualize README (nos quatro idiomas), ADRs, `ROADMAP.md` e `docs/progress.md` na mesma PR.

## Ambiente de desenvolvimento

Requisitos: Node 22.12 ou superior e pnpm (a versão fica no campo `packageManager` do `package.json`, a partir da etapa 0). Os comandos ficam registrados no [`CLAUDE.md`](CLAUDE.md).

## Regras que toda contribuição respeita

- **Quem decide é código.** Nenhuma regra delega a decisão a um modelo de linguagem.
- **Falha fechada.** Todo caminho de erro resulta em bloqueio, com teste.
- **Sem rede nos testes.** Use as fixtures de `benchmark/fixtures/`. Para gravar novas, só metadados: nunca baixe tarball nem wheel, nunca instale.
- **Nunca instale nem execute pacote malicioso ou suspeito**, nem para testar.
- **Teste primeiro.** Todo falso positivo ou bypass vira caso em `benchmark/cases/` antes da correção.
- **Poucas dependências de runtime.** Dependência nova só com motivo explicado na PR e aprovação, com versão exata e licença compatível com Apache-2.0.
- **Zero burocracia para o usuário.** Nada que exija passo extra além de instalar o plugin.
- **Sem invenção.** Não declare funcionalidades, números, versões ou resultados que não foram verificados.

## Checklist do PR

- [ ] Testes novos ou atualizados, e a suíte passa
- [ ] `pnpm lint && pnpm typecheck && pnpm test` passam
- [ ] Documentação, ADRs e `docs/progress.md` atualizados
- [ ] Mudança em regra, leitor de comandos ou autoproteção acompanhada de caso de bypass ou falso positivo

## Segurança

Vulnerabilidades não vão em issues públicas. Veja [`SECURITY.md`](SECURITY.md).
