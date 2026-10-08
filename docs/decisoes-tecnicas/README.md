# Decisões técnicas (ADRs) — PeopleFlow v2.1

Numeração própria deste repositório (as ADRs do protótipo .NET são históricas). O padrão da casa foi recebido em 08/10/2026 (`../padrao-casa/`, `../padrao-imobgest-pendente.md`); a ADR 0007 registra o que foi adotado.

| ADR | Título | Classificação | Situação |
|---|---|---|---|
| [0001](0001-repositorio-proprio.md) | Repositório próprio do PeopleFlow v2.1 | [DEF] (decisão do responsável, 07/10/2026) | Aceita |
| [0002](0002-runtime-provisorio.md) | Node.js LTS provisório, sem framework | [ASSUNÇÃO TÉCNICA TEMPORÁRIA] | **Substituída em parte pela 0007** (Express e Prisma); Node.js = padrão da casa, formalizar D30 |
| [0003](0003-frontend-javascript-puro.md) | Front-end em JavaScript puro e CSS, sem framework | [DEF] (v2.1, P1/D30) + fundação provisória | Aceita |
| [0004](0004-mysql-e-bancos-isolados.md) | MySQL 8.4, bancos de desenvolvimento e teste isolados, configuração por ambiente | [DEF] (MySQL) + [DECISÃO TÉCNICA] (isolamento) | Aceita |
| [0005](0005-estrategia-de-testes.md) | Estratégia de testes (unitário, MySQL real, E2E, lint, format, segredos) | [DECISÃO TÉCNICA] reversível | Aceita |
| [0006](0006-seguranca-desde-o-primeiro-commit.md) | Segurança desde o primeiro commit | [DECISÃO TÉCNICA DE SEGURANÇA] | Aceita |
| [0007](0007-adocao-do-padrao-da-casa.md) | Adoção do padrão da casa: Express, Prisma com MySQL, visual em JavaScript puro | [DECISÃO TÉCNICA] + F-01 a F-03 | Aceita (M0-A2) |
| [0008](0008-login-proprio.md) | Login próprio com JWT em cookie HttpOnly | F-01, F-03 + [DECISÃO TÉCNICA DE SEGURANÇA] | Aceita (M0-A3) |
