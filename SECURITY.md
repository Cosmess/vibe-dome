# Política de segurança

## Reportando uma vulnerabilidade

**Não abra issue pública** para vulnerabilidades no próprio vibe-dome. Use o relato privado do GitHub: aba **Security** do repositório, **Report a vulnerability**. Inclua versão ou commit, sistema operacional, o comando exato que o agente rodou, o resultado esperado e o obtido e, se possível, uma sugestão de correção.

O projeto é mantido por uma pessoa, então os prazos são de melhor esforço: a intenção é confirmar o recebimento em poucos dias e combinar a divulgação coordenada depois da correção. Não há programa de recompensas.

## Versões suportadas

Só a versão mais recente do plugin recebe correções. Para atualizar: `claude plugin update vibe-dome@vibe-dome`.

## O que é relevante

- Comando de instalação que passa pelo hook sem ser analisado (bypass do leitor de comandos).
- Pacote malicioso conhecido (`MAL-` no OSV) liberado.
- Contorno da autoproteção: agente que consegue rodar `vibe-dome allow` ou `remove`, editar a configuração do vibe-dome, trocar o registry ou religar scripts.
- Falha do hook (erro, timeout, resposta malformada) que resulta em liberação em vez de bloqueio.
- Injeção vinda de README ou metadados de pacote que altere a decisão.
- Execução de código de terceiros pelo próprio vibe-dome durante a análise.
- Falhas na cadeia de suprimentos do repositório (workflows, dependências).

**Pacote falso que passou** ou **pacote legítimo bloqueado** não é vulnerabilidade: abra uma issue normal. Todo caso vira teste.

O [modelo de ameaças](docs/threat-model.md) lista os controles pretendidos e os riscos residuais conhecidos.

## Pesquisa responsável

Nunca instale nem execute pacotes maliciosos para testar o vibe-dome, nem publique pacotes falsos em registries públicos para provar um bypass. Descreva o caminho com metadados e com o comando que o agente rodaria; os testes do projeto usam respostas gravadas dos registries.
