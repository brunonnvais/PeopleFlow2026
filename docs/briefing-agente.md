# PeopleFlow v2.1 — briefing para agentes

Situação em 08/10/2026. Leia isto antes de qualquer tarefa; depois, `CLAUDE.md` (regras obrigatórias) e os documentos citados.

## 1. O que é
Sistema de **gestão de pessoas do Grupo Serbom**, construído do zero pela equipe interna com apoio de IA (D36). Reúne **41 funcionalidades (F01–F41)** em **10 entregas**: 1.0 (M0) → 1.1 (M1) → 1.2 (M2) → 1.3 (M3) → 2.1 → 2.2 → 2.3 → 2.4 → 3.1 → 3.2.

- **Fase 1** (foco atual):
  - **1.0 (M0):** fundação e cadastro de colaboradores. F35 perfis, F36 parametrização, F37 auditoria/dupla checagem, F38 grids, F39 cadastro, F40 importador e carga dos 493, F41 checagem eSocial.
  - **1.1 (M1):** estrutura e aprovações (F01 organograma, F02 cargos e salários, F03 cópia dos centros de custo do ERP, F32 Central de Interações, F33 procuração).
  - **1.2 (M2):** férias e ponto (F04, F05).
  - **1.3 (M3):** presença física P2P e painel do gestor (F06, F07, F30).
- **Pilotos:** Ivonilda (RH) e Meire (DP). Um **marco só fecha quando o piloto usa a entrega** (D37), não quando o código fica pronto.
- **Pessoas:** Bruno Novais (responsável). Antonio Tadeu (decisões [DEF] e dono da especificação). Priscila (padrão técnico da casa, ImobGest).

## 2. Fontes (hierarquia)
1. `docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.1.pdf` — **única fonte de requisitos** (há uma extração em `.txt` para busca).
2. `docs/especificacao/PeopleFlow_Backlog_Fase1_v0.4.pdf` — planejamento **derivado**; nunca sobrescreve a v2.1.
3. `docs/rebaseline-v2.1/` — divergências (DV-R01…DV-R14), backlog M0, LGPD, reuso do protótipo, perguntas.
4. `docs/padrao-casa/` — padrão do ImobGest: guia visual em PDF e respostas da Priscila. A classificação item a item fica em `docs/padrao-imobgest-pendente.md`.
5. `docs/decisoes-em-aberto.md` — decisões D1–D40 em aberto, perguntas P-xx, pendências T-xx e decisões do responsável F-01 a F-04.
6. `docs/decisoes-tecnicas/` — ADRs 0001 a 0008.

Histórico: a v2.0 e o protótipo .NET (repositório `C:\Projetos\PeopleFlow`, tag `prototype/v2.0-dotnet-sprint3-approved`; **arquivado em 15/12/2026**, AN-1) servem só como lições. **Nunca copiar código dele.**

## 3. Stack (decidida)
| Camada | Escolha | Origem |
|---|---|---|
| Front-end | **JavaScript puro + CSS**, sem framework (React/Vue/MUI proibidos), reproduzindo o padrão visual do ImobGest | v2.1 P1/D30 [DEF]; F-02 (DV-R12) |
| Back-end | **Node.js 24 + Express 5.2.1** | Padrão da casa (D30 a formalizar com o Tadeu) |
| Banco | **MySQL 8.4** (Docker local, porta 3310) + **Prisma 6.19.3** (19/11/2026; plano do 7: `docs/planos/1.2.2-prisma-7.md`) e migrations do Prisma | v2.1 [DEF]; casa usa SQL Server (DV-R13) |
| Login | Próprio, usuário/senha; **JWT em cookie `__Host-pf_session` HttpOnly/Secure/SameSite=Strict** | F-01, F-03; ADR 0008 |
| Testes | `node:test` (unitário), MySQL real (integração, bancos descartáveis `pf_test_*`), Playwright + Edge (E2E), ESLint, Prettier, varredura de segredos, `npm audit` | ADR 0005 |
| Deploy (futuro) | Nginx + PM2 + Cloudflare Tunnel | Padrão da casa |

## 4. Arquitetura do código
```
src/server/core/       domínio e casos de uso, SEM I/O (teste de arquitetura garante)
  access/              F35: perfis como dados, matriz perfil×módulo×ação, systemKey dos perfis oficiais
  audit/               F37: trilha canônica, projeção de leitura, portão D10 (NÃO implementa D10)
  parameters/          F36: motor (catálogo da 1.0 vazio — P-42)
  collaborators/       F39: cadastro mínimo (chave funcional e unidade = políticas injetadas)
  import/              F40: motor de importação (tabela → validação → conferência → gravação)
  esocial/             F41: modelo normalizado + comparação (sem XML no núcleo)
  auth/                login, senha scrypt, limitador, usuário logado
src/server/adapters/   memory/ (testes), prisma/ (MySQL), csv/, esocial-xml/ (PROTÓTIPO SINTÉTICO), auth/ (JWT)
src/server/http/       Express: app.js, auth-routes.js, static-files.js
src/web/               casca JS puro: index.html, css/tokens.css + base.css, js/app.js, pages/login.js
prisma/                schema.prisma + migrations (com triggers: auditoria append-only, system_key imutável)
tests/                 unit/, integration/, e2e/, contracts/ (mesma suíte para memória e Prisma)
```

## 5. Onde estamos
| Etapa | Situação | Referência |
|---|---|---|
| R0 — rebaseline para a v2.1 | Concluída | `docs/rebaseline-v2.1/` |
| M0-A1 — fundação técnica | **Aprovada**, na `main` | tag `checkpoint/m0-a1-approved` |
| M0-B0 — núcleo headless de F35, F36, F37, F39, F40, F41 | **Aprovada**, na `main` | tag `checkpoint/m0-b0-approved`; `docs/m0-b0-nucleo-headless.md` |
| M0-A2 — padrão da casa (Express, Prisma/MySQL, visual do guia) | Pronta, **aguardando aprovação de merge** | branch `feature/m0-a2-house-standard`; ADR 0007 |
| M0-A3 — login próprio | Pronta, **aguardando aprovação** (empilhada sobre a M0-A2) | branch `feature/m0-a3-login`; ADR 0008 |

Por funcionalidade (M0):
- **F35** — núcleo, login e sessão feitos. Faltam: tela de perfis/usuários, gestão de usuários e recuperação de senha.
- **F36** — motor feito; nenhum parâmetro da 1.0 definido; sem tela.
- **F37** — trilha e projeção feitas. **D10 (dupla checagem) NÃO está implementada**; sem tela.
- **F38** — grid **não iniciado** (padrão visual definido no guia).
- **F39** — núcleo feito; decisões funcionais pendentes; sem tela.
- **F40** — motor feito (só CSV sintético); Excel, conversão por IA e dados reais pendentes; sem tela.
- **F41** — comparação feita; leitor de XML real e decisões de correspondência pendentes; sem tela.

**Nenhuma tela de módulo e nenhuma API de módulo existem ainda.** Só a casca, com Início, Situação do projeto e login.

Testes na branch M0-A3: 157 unitários, 21 de integração e 12 E2E, todos verdes no `npm run ci`.

## 6. Como rodar (PowerShell, em `C:\Projetos\PeopleFlow-v21`)
```powershell
npm install
npm run db:up            # MySQL 8.4 (porta 3310)
npm run db:migrate       # migrations do Prisma no banco do PF_ENV
npm run db:seed:dev      # grupos oficiais + usuários fictícios (admin, rh, dp, gestor, diretoria, gestor-area .ficticio)
npm run dev              # http://localhost:5080 (senha: PF_DEV_USERS_PASSWORD do .env)
npm run ci               # gate completo: lint, formatação, segredos, unitários, MySQL, E2E, auditoria
```
O `.env` é local e nunca vai para o Git (modelo em `.env.example`).

## 7. Regras inegociáveis
- **Não inventar** regra, campo, status, fluxo, perfil, aprovação ou integração. Uma lacuna vira pergunta em `docs/decisoes-em-aberto.md`, ou política injetada sem valor padrão.
- **[PROPOSTA] não é [DEF]; [EM ABERTO] não se resolve sozinho.**
- **Perfis são dados**, nunca `if (perfil === 'DP')`. A única exceção controlada é a `systemKey` do seed, quando a baseline nomeia um perfil (ex.: o salário do S-1200 "só ao perfil DP").
- **Autorização sempre no servidor**, pela identidade da sessão; nunca confiar no navegador.
- **D10:** "qualquer alteração exige dupla checagem e aprovação". Toda escrita passa pelo portão; ninguém declara D10 cumprida.
- **Dados:** nenhum dado real, nenhum dado real enviado a IA e nada dos 493 colaboradores antes do registro LGPD (`docs/rebaseline-v2.1/07`). Testes usam só dados sintéticos.
- **Segredos:** nenhum no Git; testes nunca usam o banco de Development.
- **Celular:** obrigatório desde a 1.0 (390×844, alvos de 44 px).
- **Fluxo obrigatório:** especificação → backlog → decisões → perguntas → implementação → testes → revisão independente → QA → aprovação do Bruno → homologação pelo piloto.
- **Git:** commits pequenos; merge na `main` só com aprovação explícita (fast-forward e tag de checkpoint); nunca reescrever histórico.

## 8. Decisões em aberto que travam trabalho
- **Cadastro (F39) e importação (F40):**
  - CPF no cadastro (P-17); chave funcional (P-24, P-32); unidade (P-33, P-34); transições de situação (P-37); data de desligamento (P-38).
  - Política do lote da importação (P-36); como a D10 se aplica à carga (P-23, P-35).
- **Acesso e sigilo:**
  - Matriz inicial de permissões (P-40); vários perfis por usuário (P-47); nível de sigilo da D25 (P-41); quem vê valores sensíveis da auditoria (P-48).
- **Checagem eSocial (F41):**
  - Correspondência entre XML e cadastro (P-45); referência salarial (P-28); conjunto comparado (P-44); eventos sem correspondência (P-46).
- **Carga real:** ferramenta de IA, contrato, retenção e LGPD (P-25, P-26, P-27).
- **Externas:**
  - API de centros de custo do ERP (D26, trava a M1); Central única (D40); matriz de aprovadores (D29).
  - Layout do ControlID (D28, trava a M2); API do P2P (D27, trava a M3); regra de VA (D5); média de mercado (D3).
- **Novas (08/10/2026):** empresa no contexto da sessão (P-49); identidade visual × guia da casa (seção 10).

## 9. Próximos passos naturais (cada um exige autorização)
1. Aprovar e mesclar a M0-A2 e a M0-A3 na `main`.
2. F38: componente de grid (busca, filtro e ordenação por coluna, paginação no servidor, cartões no celular e, se aprovada, exportação CSV).
3. Telas da M0, nesta ordem: colaboradores (F39), importação com conferência (F40), checagem eSocial (F41), perfis e usuários (F35), parametrização (F36) e auditoria (F37).
4. Fluxo operacional da D10, depois da resposta à P-23/P-35.
5. Carga real dos 493, só depois do registro LGPD e das decisões do F39 e do F40.

## 10. Materiais novos de 08/10/2026 (ainda não incorporados)
- **Cronograma** (`Cronograma de entrega PeopleFlow - Bruno.pdf`): 3 ondas, de 13/10/2026 a 22/01/2027. Avaliação em `docs/avaliacao-cronograma-e-identidade.md`.
- **Identidade visual do PeopleFlow** (Antonio Tadeu): logo, 16 ícones, spinner, cores Petróleo #0E7C86, Menta #5ED3C0, Coral #F26B4F e Tinta #12202B, fontes Sora e DM Sans. **Decidido pelo Tadeu (F-10, 08/10/2026):** identidade do PeopleFlow em tema escuro (Tinta, Petróleo, Menta, Sora/DM Sans, spinner, ícones de módulos, logo em curvas); o guia da casa vale só para o padrão técnico; `viadoc.svg` proibido.
