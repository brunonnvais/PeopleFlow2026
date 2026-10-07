# Padrão técnico do ImobGest — checklist para o modelo da Priscila

**[PENDÊNCIA TÉCNICA — MODELO A SER FORNECIDO PELA PRISCILA]**

O PeopleFlow v2.1 tem repositório próprio (decisão de 07/10/2026). O ImobGest é **referência** de arquitetura, convenções, componentes, autenticação, autorização, grids, layout, padrões de API e infraestrutura. Não é preciso o repositório inteiro se o material responder a estas perguntas.

Quando o modelo chegar: preencher a coluna "Padrão do ImobGest", comparar com a fundação atual (coluna "Fundação M0-A1") e registrar o que muda na **M0-A2**. Tudo o que está marcado como provisório na fundação é substituível.

Na M0-A2, cada item recebe uma classificação: **ADOTAR**, **ADAPTAR**, **NÃO SE APLICA**, **NÃO RECOMENDADO** ou **PRECISA DE DECISÃO** (estado atual em `estado-da-arquitetura.md`).

| # | Item | Pergunta objetiva | Fundação M0-A1 (provisório) | Padrão do ImobGest |
|---|---|---|---|---|
| 1 | Runtime back-end | Node.js? Outro? | Node.js LTS — [ASSUNÇÃO TÉCNICA TEMPORÁRIA] (ADR 0002) | |
| 2 | Versão | Qual versão do runtime e política de atualização? | Node 24 (`.nvmrc`, `engines`) | |
| 3 | Framework back-end | Express, Fastify, Koa, Nest, nenhum? | Nenhum: só `node:http` | |
| 4 | Package manager | npm, pnpm, yarn? Lockfile versionado? | npm + `package-lock.json` | |
| 5 | Estrutura de pastas | Organização de módulos, camadas, rotas, serviços | `src/server`, `src/web`, `tests/*`, `db/`, `scripts/` | |
| 6 | Autenticação | Login único/SSO? Sessão (cookie) ou token? Onde fica o usuário? Expiração, logout, MFA? | **Nenhuma** (nada decidido) | |
| 7 | Autorização | Perfis/permissões existentes? Formato? Verificação no servidor por rota/ação? Reaproveitável para perfil × módulo × ação (F35)? | Nenhuma ainda (F35 não iniciado) | |
| 8 | MySQL | Versão, charset/collation, fuso horário, usuário de aplicação com menor privilégio? | MySQL 8.4, `utf8mb4_0900_ai_ci`, usuários dev/teste separados | |
| 9 | Acesso a dados | Driver, query builder ou ORM? Pool, transações, prevenção de SQL injection? | **Nenhum na aplicação**; `mysql2` só em teste | |
| 10 | Migrations | Ferramenta e convenção (nomes, rollback, seeds)? Quem aplica em produção? | Pendente (`db/README.md`) | |
| 11 | API | REST? Convenção de URLs, verbos, paginação, filtros, ordenação, erros, versionamento, formato de datas | Só `/health/live`; `/api/*` → 404 | |
| 12 | Componentes | Como a biblioteca é distribuída (pacote, cópia, CDN)? Lista de componentes? Exemplos de uso? | Componentes mínimos próprios (`src/web/js`) | |
| 13 | Grid | Componente de grid: classificação por coluna, filtro por coluna, paginação no servidor, celular (F38)? | Nenhum (F38 não iniciado) | |
| 14 | CSS | Metodologia, tokens/variáveis, tema, breakpoints, ícones, fontes | Tokens provisórios (`src/web/css/tokens.css`) | |
| 15 | Formulários | Padrão de formulário, máscaras (CPF, datas), estados (enviando, erro) | Nenhum | |
| 16 | Validações | Onde validam (cliente/servidor), biblioteca, mensagens em pt-BR | Regra: validação de negócio sempre no servidor | |
| 17 | Notificações | Toasts, alertas, e-mail (o adaptador de aprovações usa e-mail) | Nenhuma | |
| 18 | Logs | Formato, destino, correlação, retenção, mascaramento de dado pessoal | JSON por linha, mascaramento (`src/server/logger.js`) | |
| 19 | Erros | Tratamento global, página de erro, código de correlação ao usuário | Mensagem genérica + `X-Correlation-Id` | |
| 20 | Testes | Bibliotecas de unitário e integração; banco de teste | `node:test` + MySQL real (ADR 0005) | |
| 21 | E2E | Ferramenta e convenções | Playwright + Edge (ADR 0005) | |
| 22 | CI/CD | Plataforma (GitHub Actions, Azure DevOps, GitLab?), etapas, aprovação de deploy | `npm run ci` local; nenhum pipeline de plataforma | |
| 23 | Docker | Imagens usadas em desenvolvimento e produção | MySQL 8.4 em Docker (dev/teste) | |
| 24 | Deploy | Onde roda (servidor, nuvem, IIS, PM2, container)? HTTPS, proxy reverso | Não definido | |
| 25 | Secrets | Onde ficam os segredos por ambiente (cofre, variáveis, arquivo)? | Variáveis de ambiente; `.env` local não versionado | |
| 26 | Central de Interações | A Central existente expõe API a sistemas externos (modelo 1B)? Contrato? | Não aplicável na M0 (F32 é M1) | |
| 27 | Convenções de código | Lint, formatação, nomenclatura, idioma do código | ESLint + Prettier provisórios; código em inglês, UI em pt-BR | |
| 28 | Segurança | Cabeçalhos HTTP, CORS, CSRF, rate limit, auditoria de dependências | CSP restritiva, nosniff, no-referrer, frame DENY; `npm audit` | |
