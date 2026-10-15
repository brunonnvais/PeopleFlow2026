# PeopleFlow

Sistema de Gestão de Pessoas do Grupo Serbom. Entrega 1.0 (M0): fundação (M0-A1) e núcleo headless de F35–F41 (M0-B0) aprovados; aderência ao padrão da casa (M0-A2) em andamento.

- Baseline vigente: `docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.4.pdf` (desde 14/10/2026; a v2.1 e a v2.3 são históricas — `docs/especificacao/README.md`)
- Guia para agentes e regras: `CLAUDE.md`
- Padrão técnico da casa (ImobGest): `docs/padrao-casa/` e `docs/padrao-imobgest-pendente.md`

## Requisitos locais
- Node.js 24 (LTS) e npm — provisório (ADR 0002)
- Docker (MySQL 8.4)
- Microsoft Edge (testes E2E)

## Primeiros passos (PowerShell)
```powershell
Copy-Item .env.example .env       # preencha as senhas no .env (nunca versionar)
npm install
npm run db:up                     # MySQL na porta 3310; aguarde "healthy" em: docker compose ps
npm run db:migrate                # migrations do Prisma no banco de desenvolvimento
npm run db:seed:dev               # grupos oficiais + usuários fictícios (admin, rh, dp, gestor, diretoria, gestor-area .ficticio)
npm run dev                       # http://localhost:5080 com recarga automática (login: senha PF_DEV_USERS_PASSWORD do .env)
npm run ci                        # lint, formatação, segredos, testes rápidos, MySQL, E2E e auditoria
```
