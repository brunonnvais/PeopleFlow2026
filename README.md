# PeopleFlow v2.1

Sistema de Gestão de Pessoas do Grupo Serbom. **Fase atual: M0-A1 — fundação técnica** (entrega 1.0). Nenhum módulo funcional implementado ainda.

- Baseline vigente: `docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.1.pdf`
- Guia para agentes e regras: `CLAUDE.md`
- Padrão técnico da casa (pendente do modelo do ImobGest): `docs/padrao-imobgest-pendente.md`

## Requisitos locais
- Node.js 24 (LTS) e npm — provisório (ADR 0002)
- Docker (MySQL 8.4)
- Microsoft Edge (testes E2E)

## Primeiros passos (PowerShell)
```powershell
Copy-Item .env.example .env       # preencha as senhas no .env (nunca versionar)
npm install
npm run db:up                     # MySQL na porta 3310; aguarde "healthy" em: docker compose ps
npm start                         # http://127.0.0.1:5080
npm run ci                        # lint, formatação, segredos, testes rápidos, MySQL, E2E e auditoria
```
