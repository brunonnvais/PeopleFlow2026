# Padrão técnico do ImobGest — checklist e aderência (M0-A2)

**Material recebido em 08/10/2026** (fontes em `padrao-casa/`): guia visual e de interface do ImobGest (PDF) e respostas da Priscila sobre back-end, autenticação, API, deploy, segredos, componentes e tema. Itens sem resposta continuam **[PENDENTE — PADRÃO DA CASA]** e mantêm o padrão provisório da fundação.

O PeopleFlow tem repositório próprio. O ImobGest é **referência**: adota-se o padrão, não necessariamente o código.

Classificação: **ADOTAR**, **ADAPTAR**, **NÃO SE APLICA**, **NÃO RECOMENDADO**, **PRECISA DE DECISÃO**. Decisões do responsável (Bruno, 08/10/2026) em `decisoes-em-aberto.md`, seção F.

| # | Item | Fundação M0-A1 (provisório) | Padrão do ImobGest | Classificação no PeopleFlow |
|---|---|---|---|---|
| 1 | Runtime back-end | Node.js LTS (ADR 0002) | Node.js | **ADOTAR**. Formalizar D30 com o Tadeu (P1 diz "Node.js a confirmar") |
| 2 | Versão | Node 24 | Não informada | Pendente; mantém Node 24 LTS |
| 3 | Framework back-end | `node:http` | **Express** | **ADOTAR** (versão não informada: [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Express 5) |
| 4 | Package manager | npm + lockfile | Não informado | Pendente; mantém npm |
| 5 | Estrutura de pastas | `src/server`, `src/web`, `tests`, `db`, `scripts` | `backend/` + `frontend/` (React), `backend/prisma` | **ADAPTAR**: Prisma em `prisma/` na raiz do servidor; front sem build React |
| 6 | Autenticação | Nenhuma | Login próprio usuário/senha; JWT em `localStorage`, `Authorization: Bearer`; `POST /api/login`; `/api/usuarios/me`; sem SSO | **ADAPTAR**: login próprio do PeopleFlow (cada plataforma com seu login — F-01); JWT em **cookie HttpOnly, Secure, SameSite**, validade curta, proteção CSRF (F-03) |
| 7 | Autorização | Núcleo F35 (M0-B0) | Perfil e empresa dentro do JWT | **ADAPTAR**: JWT só identifica o usuário; perfis e permissões lidos do banco a cada requisição (F35, P4) |
| 8 | MySQL | MySQL 8.4 | **SQL Server** | **NÃO SE APLICA**: v2.1 fixa MySQL (P1/D30). Divergência DV-R13 (ciência) |
| 9 | Acesso a dados | Repositórios em memória (M0-B0) | Prisma Client 6.19.1 (novo); `mssql`/`poolPromise` (legado) | **ADOTAR Prisma** com MySQL (adaptadores das portas; transação Prisma = T-04). `mssql`/`poolPromise`: **NÃO RECOMENDADO** (legado) |
| 10 | Migrations | Pendente | Migrations do Prisma (`validate`, `generate`, `migrate deploy/status`) | **ADOTAR** (inclui proteção append-only da auditoria por SQL na migration) |
| 11 | API | `/health/live`; `/api/*` → 404 | Prefixo `/api/`, recursos no plural com hífen | **ADOTAR**. Formato de erro, paginação e filtros: não informados (provisório do núcleo) |
| 12 | Componentes | Componentes mínimos próprios | Sem biblioteca publicada; componentes React/MUI no repositório | **ADAPTAR — opção (A) (F-02)**: JavaScript puro reproduzindo o padrão visual; React/MUI não são adotados (DV-R12) |
| 13 | Grid | Nenhum (F38) | Cabeçalho escuro, divisores horizontais, hover, ações consistentes, paginação 5/10/25, blocos com `data-label` no celular, filtros visíveis | **ADAPTAR**: visual do guia + regras F38 (classificar/filtrar por coluna, paginação no servidor) |
| 14 | CSS | Tokens provisórios | Segoe UI/Roboto/Helvetica Neue; paleta e tokens da seção 19; raios 4-6/8-12 px; tema escuro consolidado | **ADOTAR** (tema escuro padrão; alternância futura) |
| 15 | Formulários | Nenhum | Campo 56 px (filtros 40-52), borda #555/#444, foco #2EA8FF, erro #D32F2F/#FFEBEE | **ADOTAR** visual; máscaras CPF/datas não informadas |
| 16 | Validações | Negócio no servidor | Não informado (React Hook Form disponível) | Mantém: regra no servidor; React Hook Form **NÃO SE APLICA** (A) |
| 17 | Notificações | Nenhuma | Badges; sino da Central no Header com contador | **ADAPTAR** quando houver a Central (F32, M1) |
| 18 | Logs | JSON + mascaramento | Não informado | Pendente; mantém |
| 19 | Erros | Mensagem genérica + correlação | Só visual de erro de campo | **ADOTAR** visual; tratamento mantém |
| 20 | Testes | `node:test` + MySQL real | Não informado | Pendente; mantém |
| 21 | E2E | Playwright + Edge | Não informado | Pendente; mantém |
| 22 | CI/CD | `npm run ci` local | Deploy manual, sem pipeline | **NÃO SE APLICA**; mantém `npm run ci` como gate |
| 23 | Docker | MySQL 8.4 em Docker (dev/teste) | Não informado | Pendente; mantém |
| 24 | Deploy | Não definido | Nginx (front + proxy `/api/`), PM2, Cloudflare Tunnel | **ADOTAR** (quando houver ambiente) |
| 25 | Secrets | Variáveis; `.env` local fora do Git | `.env`, `.env.development`, `.env.production` (`DATABASE_URL`, `JWT_SECRET`, `TURNSTILE_*`…) | **ADAPTAR**: `.env` por ambiente no servidor, nunca no Git; varredura de segredos mantida |
| 26 | Central de Interações | Não aplicável na M0 | Componente no Header (sino + contador) | **NÃO SE APLICA** na M0 (F32 é M1) |
| 27 | Convenções de código | ESLint + Prettier; código em inglês | Não informado | Pendente; mantém |
| 28 | Segurança | CSP, nosniff, no-referrer, frame DENY, `npm audit` | Cloudflare Turnstile no login | **ADOTAR** Turnstile no login (chaves por ambiente); demais mantidos |
| — | Tema | — | Alternância `.dark` existe; escuro consolidado | **ADOTAR** escuro como padrão |
| — | Bibliotecas de UI | — | React 19, MUI 9, Emotion, Tailwind 3, React Icons, Font Awesome, React Router, React Hook Form, Axios | **NÃO SE APLICA** (opção A). Variações legadas da seção 17 do guia: **NÃO RECOMENDADO** |
| — | Contexto de empresa na sessão | — | `empresa_id`/`empresa_sigla` no token | **PRECISA DE DECISÃO** (P-49) |
