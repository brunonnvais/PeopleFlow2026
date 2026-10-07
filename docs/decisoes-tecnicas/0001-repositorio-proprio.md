# ADR 0001 — Repositório próprio do PeopleFlow v2.1

- **Classificação:** [DEF] — decisão do responsável pelo projeto (Bruno Novais), 07/10/2026
- **Situação:** Aceita

## Decisão
- O PeopleFlow v2.1 tem **repositório próprio** (`C:\Projetos\PeopleFlow-v21`), com Git e histórico novos.
- **Não** usa o repositório do ImobGest e **não** é monorepo compartilhado com ele.
- O ImobGest é referência (arquitetura, convenções, componentes, autenticação, autorização, grids, layout, APIs, infraestrutura) quando a Priscila fornecer o modelo.
- O protótipo .NET (`C:\Projetos\PeopleFlow`, tag `prototype/v2.0-dotnet-sprint3-approved`) **não é copiado**: só a documentação relevante da R0 e a matriz de comportamentos reaproveitáveis (`docs/rebaseline-v2.1/`).

## Consequências
- Pipelines, convenções e dependências deste repositório não se misturam com o protótipo.
- A aderência ao padrão da casa acontece na M0-A2.
