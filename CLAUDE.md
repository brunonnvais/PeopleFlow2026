# PeopleFlow — guia para agentes (baseline v2.4)

## 1. O que é
Sistema de Gestão de Pessoas do Grupo Serbom, construído pela equipe interna com apoio de IA (D36). **48 funcionalidades (F01–F48, v2.4)** em 10 entregas: **1.0 (M0)** → 1.1 (M1) → 1.2 (M2) → 1.3 (M3) → 2.1 → 2.2 → 2.3 → 2.4 → 3.1 → 3.2. Fase 1 em 3 ondas (D43): **Onda 1 = entregas 1.0 e 1.1** (inclui F42–F48 e o organograma gráfico, D46, D57), aceites em 12/11, 10/12 e 26/01. Pilotos: Ivonilda (RH) e Meire (DP). Marco só fecha quando o piloto **usa** a entrega (D37).

**Fase atual (14/10/2026):** a M0 está construída com dados fictícios e mesclada na `main` (tags `checkpoint/...`): fundação e login próprio, F38 grids, F39 cadastro, F37 histórico, F35 fase A (perfis), F40 fase A (prévia da importação, sem gravar) e F41 fase A (checagem eSocial só leitura). Em 14/10 o Tadeu respondeu a pauta (v2.4, D51 a D58): dupla checagem com quem aprova o quê, carga tudo ou nada com conferência de 20%, gestão de usuários com e-mail, grupos e "ver salário", chave CPF + empresa, mínimo de LGPD na Onda 1 e teste da Meire em 04/11 com dados reais. Estimativa para 16/10: `docs/estimativa-onda1-16-10.md`. Decisões em aberto: `docs/decisoes-em-aberto.md`. **Não iniciar a 1.1 (inclusive F42–F47), gestão de usuários, dados reais, XML real do eSocial nem a carga dos 493 sem autorização explícita do Bruno.**

## 2. Fontes (hierarquia)
1. `docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.4.pdf` — **BASELINE VIGENTE desde 14/10/2026 e única fonte de requisitos** (texto para busca: `..._v2.4.md`; em dúvida, prevalece o PDF). Origem das decisões D51–D58: `PeopleFlow_Respostas_Tadeu_2026-10-14.*`. O que mudou: `docs/rebaseline-v2.3/01-mudancas-e-impacto.md` e `docs/rebaseline-v2.4/01-respostas-e-impacto.md`. A v2.3 e o extrato de 14/10 são históricos.
2. `docs/especificacao/PeopleFlow_Backlog_Fase1_v0.4.pdf` — **DERIVADO** (planejamento). Nunca sobrescreve a v2.4; não cobre F42–F48. O `PeopleFlow_Registro_Responsaveis_e_Pendencias_2026-10-14.md` também é derivado (gestão do projeto).
3. `docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.1.pdf` — **HISTÓRICA** desde 14/10/2026 (a v2.2 não foi recebida). `docs/rebaseline-v2.1/` — R0: ordem, divergências (registro único, DV-R01 em diante), backlog M0, LGPD, reuso do protótipo, perguntas.
4. A v2.0 e o protótipo .NET são **históricos**. O protótipo foi **ARQUIVADO em 15/12/2026** (NSI-236, decisão AN-1): outro repositório (`C:\Projetos\PeopleFlow`), referência na tag `prototype/v2.0-dotnet-sprint3-approved`, nada apagado. Serve para lições, nunca para requisito nem para copiar código; não recebe código novo.

Divergência → registrar como `[DIVERGÊNCIA DOCUMENTAL]` em `docs/rebaseline-v2.1/05-divergencias-documentais.md` e avisar. Nunca escolher em silêncio.

## 3. Stack
| Item | Situação |
|---|---|
| Front-end | **JavaScript puro, sem framework, + CSS** ([DEF], v2.1 P1/D30). Proibido React, Vue, Angular, Svelte, MUI. **Reproduz o padrão visual do ImobGest** (guia em `docs/padrao-casa/`; decisão F-02, DV-R12); tema escuro |
| Back-end | **Node.js** (padrão da casa; formalizar D30 com o Tadeu) + **Express** (padrão da casa). Versões não informadas pela casa |
| Banco | **MySQL** ([DEF]; a casa usa SQL Server — DV-R13); 8.4 em Docker na porta 3310; dev e teste isolados. Acesso a dados e migrations: **Prisma** (padrão da casa) |
| Autenticação | **Login próprio** do PeopleFlow (F-01, DV-R14); JWT em **cookie HttpOnly** (F-03). O token só identifica o usuário: perfis e permissões vêm do banco (F35) |
| Padrão ImobGest | Recebido em 08/10/2026: `docs/padrao-casa/` e classificação em `docs/padrao-imobgest-pendente.md`. Item não informado pela casa continua **[PENDENTE — PADRÃO DA CASA]**: não inventar |

## 4. Regras fundamentais
- **Não inventar** regra, campo, status, fluxo, perfil, aprovação, integração ou comportamento. Lacuna → pergunta em `docs/decisoes-em-aberto.md`.
- Preservar as marcações funcionais `[AAV]`, `[IVONILDA]`, `[DEF]`, `[PROPOSTA]` (nunca tratar como [DEF], mesmo que o backlog trate), `[EM ABERTO]` (nunca resolver sozinho). Engenharia: `[DECISÃO TÉCNICA]`, `[DECISÃO TÉCNICA DE SEGURANÇA]`, `[PROPOSTA TÉCNICA]`, `[ASSUNÇÃO TÉCNICA TEMPORÁRIA]`, `[ASSUNÇÃO FUNCIONAL TEMPORÁRIA]` (+ pergunta registrada), `[PENDÊNCIA TÉCNICA]`.
- **D10/F37**: "qualquer alteração exige dupla checagem e aprovação". Não reduzir a "só dado sensível" (DV-R01).
- **Perfis são dados**: ADMIN, RH, DP, GESTOR, COLABORADOR são seeds, nunca enum; nunca `if (perfil === 'DP')`; mecanismo perfil × módulo × ação dinâmico. Quando a baseline liga uma regra a um perfil, a regra vira **permissão da matriz concedida a grupos**, nunca código por perfil. Salário: "ver salário" é permissão própria dada a grupos (v2.4, D54); hoje ninguém vê o S-1200 (P-72). A identidade técnica do seed (`systemKey`) só é usada para a P-63 (ADMIN oficial não pode ser inativado).
- **Autorização sempre no servidor**; o front-end nunca é barreira. Escopo pela identidade autenticada, nunca por IDs do navegador.
- Regras de negócio sempre no servidor. Nada de Alterdata por integração (D2). P2P: nunca dado biométrico.
- Ordem de entrega: nunca antecipar funcionalidade de outra entrega. A Onda 1 junta as entregas 1.0 e 1.1 no calendário (D46), mas cada parte da 1.1 só começa com autorização explícita do Bruno. Decisão em aberto vira política injetada obrigatória ou bloqueio pendente, nunca valor padrão no código.
- Celular desde a 1.0 (P2): telas mobile-first, 390×844 no QA, alvos de 44px.

## 5. Segurança
- Nenhum segredo no Git (`.env` local; `.env.example` sem valores; `npm run secrets:scan`).
- Teste nunca usa banco de Development/Produção (trava `src/server/db-guard.js` + usuários separados).
- Logs nunca com dado pessoal, salarial ou segredo (`src/server/logger.js`); nunca query string no log.
- **Dados reais e IA**: nenhum dado real (Alterdata, eSocial, planilhas) enviado a IA nem carregado sem o registro LGPD completo (`docs/rebaseline-v2.1/07-riscos-lgpd-dados-ia.md`). **Nesta sessão de desenvolvimento: nenhum dado real e nenhuma conversão de PDF.** A conversão dos relatórios do Alterdata pelo Claude (v2.4, D52) é tarefa do DP, com uso aprovado pelo Tadeu, depois do registro LGPD completo (a retenção, C9, está em aberto). Testes só com dados sintéticos.
- Dependências fixadas e auditadas (`npm audit`).
- **Pasta de entrada** (`C:UserssnovaisINFORMAÇÕES GERAIS PEOPLEFLOW`): tudo o que chega da Meire, Ivonilda, Alessandra, TI e Tadeu. **Consulte sempre** que um item depender de informação de fora. **Só leitura:** nunca copiar para o repositório nem fazer commit dos arquivos; para testes, criar dados fictícios a partir da estrutura. Registro dos retornos em `docs/decisoes-em-aberto.md`.

## 6. Fluxo e QA
especificação → backlog → decisões → perguntas → implementação → testes → **revisão independente** (outro agente/modelo) → QA → **Bruno aprova** → piloto homologa → produção (`docs/fluxo-de-desenvolvimento.md`; adaptação da 9.2 é [PROPOSTA]). Use a skill `.claude/skills/peopleflow/SKILL.md` para qualquer tarefa funcional.

## 7. Comandos (PowerShell, na raiz)
```powershell
Copy-Item .env.example .env       # preencher senhas (nunca versionar)
npm install
npm run db:up                     # MySQL 8.4 (porta 3310)
npm run db:migrate                # prisma migrate deploy no banco do PF_ENV (trava de banco)
npm run db:seed:dev               # SÓ development: perfis oficiais + usuários fictícios (senha: PF_DEV_USERS_PASSWORD)
npm start                         # http://127.0.0.1:5080
npm run test:unit                 # rápidos (node:test)
npm run test:integration          # MySQL real
npm run test:e2e                  # Playwright + Edge
npm run lint; npm run format:check; npm run secrets:scan; npm run audit
npm run ci                        # gate completo (local)
```

## 8. Onde fica cada coisa
| O quê | Onde |
|---|---|
| Baseline | `docs/especificacao/` |
| Rebaseline | `docs/rebaseline-v2.4/` (respostas de 14/10) · `docs/rebaseline-v2.3/` (v2.1 → v2.3) · `docs/rebaseline-v2.1/` (R0 e registro de divergências) |
| Decisões técnicas | `docs/decisoes-tecnicas/` |
| Decisões em aberto e pendências | `docs/decisoes-em-aberto.md` |
| Pasta de entrada (só leitura; Meire, Ivonilda, Alessandra, TI, Tadeu) | `C:UserssnovaisINFORMAÇÕES GERAIS PEOPLEFLOW` |
| Padrão ImobGest (fontes e classificação) | `docs/padrao-casa/` · `docs/padrao-imobgest-pendente.md` |
| Estado da arquitetura (definido × provisório) | `docs/estado-da-arquitetura.md` |
| Testes e cenários a portar | `docs/estrategia-de-testes.md` |
| Fluxo de desenvolvimento | `docs/fluxo-de-desenvolvimento.md` |
| Núcleo M0-B0 (regras e casos de uso) | `docs/m0-b0-nucleo-headless.md` · código em `src/server/core/` |
| Servidor | `src/server/` · Front-end: `src/web/` · Banco: `db/` · Testes: `tests/` |
