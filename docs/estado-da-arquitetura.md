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

## M0-A2 — aderência ao padrão da casa (material recebido em 08/10/2026)
Fontes em `padrao-casa/`; classificação item a item em `padrao-imobgest-pendente.md`; decisões do responsável F-01 a F-04 em `decisoes-em-aberto.md`, seção F. Divergências DV-R12 a DV-R14 para ciência do Tadeu.

| Antes provisório | Agora |
|---|---|
| Node.js | Padrão da casa (formalizar D30 com o Tadeu); versão 24 LTS mantida (não informada) |
| `node:http` | **Express** (padrão da casa) |
| Mecanismo de acesso a dados / migrations | **Prisma + migrations do Prisma**, com **MySQL** (a casa usa SQL Server; a v2.1 fixa MySQL — DV-R13) |
| Autenticação | **Login próprio** do PeopleFlow (F-01) com JWT em **cookie HttpOnly** (F-03) |
| Autorização | Núcleo F35; o token só identifica o usuário |
| Componentes visuais / grids | **JavaScript puro reproduzindo o guia visual** (F-02); tema escuro |
| Deploy | Nginx + PM2 + Cloudflare Tunnel (quando houver ambiente) |
| CI/CD | A casa não tem pipeline: `npm run ci` local continua sendo o gate |

**Implementado na branch `feature/m0-a2-house-standard` (ADR 0007):** Express no lugar do `node:http`; Prisma 6.19.1 com MySQL (schema, migration inicial com triggers append-only e `system_key` imutável, adaptadores das seis portas, transação serializável, `npm run db:migrate`); padrão visual do guia na casca (tema escuro, Header 64 px, Sidebar 256 px, menu recolhível no celular). **Implementado na branch `feature/m0-a3-login` (ADR 0008):** login próprio (F-01), JWT em cookie HttpOnly/Secure/SameSite=Strict com sessão de 30 min deslizante (F-03), `/api/login`, `/api/logout`, `/api/usuarios/me`, tela de login do guia, `npm run db:seed:dev`. **Não implementado:** Turnstile (chaves), gestão de usuários, recuperação de senha, telas de módulo e API funcional.

Continuam **[PENDENTE — PADRÃO DA CASA]** (não informados): versão do Node e do Express, gerenciador de pacotes, logs/observabilidade, testes e E2E, lint/formatação, Docker, CORS/CSRF/limite de requisições, formato de erro, paginação e filtros da API. Mantêm o padrão provisório da fundação.
