# Estado da arquitetura — checkpoint M0-A1

M0-A1 aprovada. Checkpoint: tag `checkpoint/m0-a1-approved` → commit `fb0a409` (`chore: initialize PeopleFlow v2.1 foundation (M0-A1)`).

## [DEFINIDO]
- Repositório próprio do PeopleFlow (sem monorepo com o ImobGest).
- Front-end em JavaScript puro + CSS (sem React, Vue, Angular, Svelte).
- JavaScript no servidor.
- MySQL.
- Testes automatizados.
- Integração com MySQL real.
- E2E.
- Varredura de segredos.
- Proteção contra testes atingirem Development (e Produção).
- Configuração por ambiente.

## [PROVISÓRIO]
Não promover a [DEF] antes da análise do padrão fornecido pela Priscila (M0-A2).
- Node.js.
- Versão do Node (24).
- `node:http`.
- Organização definitiva do back-end.
- Mecanismo de acesso a dados.
- Migrations.
- Autenticação.
- Autorização.
- Componentes visuais.
- Grids.
- CI/CD definitivo (hoje: `npm run ci` local).
- Deploy.
- Observabilidade.

## Até nova autorização
- ~~Não iniciar F35–F41~~ → **substituído pela autorização da M0-B0** (núcleo headless, abaixo). F38 continua não iniciado.
- Não criar arquitetura adicional para antecipar o padrão do ImobGest.
- Não instalar frameworks por conveniência.
- Não fazer mudanças estruturais.

## M0-B0 — núcleo funcional headless: APROVADA (tag `checkpoint/m0-b0-approved` → `6234a61`, mesclada na main por fast-forward)
Autorizado: regras, modelos, validações, casos de uso e testes de F35, F36, F37, F39, F40 e F41, **sem** UI, API HTTP, autenticação ou banco definitivo. Detalhe: `m0-b0-nucleo-headless.md`.
- Núcleo em `src/server/core/` (sem I/O, verificado por teste de arquitetura); repositórios em memória em `src/server/adapters/memory/` (**temporários e removíveis**).
- Decisões funcionais em aberto entram como **política injetada obrigatória** ou bloqueio pendente (`decisoes-em-aberto.md`, seção E).

### [PENDENTE — PADRÃO DA CASA]
Nada disto foi finalizado na M0-B0:
- Autenticação, sessão e identidade corporativa (o núcleo recebe só `{ userId }`).
- Componentes visuais, formulários definitivos, F38 visual e grid.
- Padrão final de API (nenhum endpoint criado).
- ORM/query builder, migrations definitivas e trilha append-only no banco.
- Logging corporativo (o logger atual é provisório).
- CI/CD definitivo e deploy.

## Próximo passo: M0-A2 — aderência ao padrão da casa
Quando o material da Priscila chegar, cada item de `padrao-imobgest-pendente.md` será classificado como **ADOTAR**, **ADAPTAR**, **NÃO SE APLICA**, **NÃO RECOMENDADO** ou **PRECISA DE DECISÃO**. O PeopleFlow continua em repositório próprio; não é necessário acesso ao repositório inteiro do ImobGest se o material for suficiente.
