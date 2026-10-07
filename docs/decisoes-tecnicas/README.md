# Decisões técnicas (ADRs) — PeopleFlow v2.1

Numeração própria deste repositório (as ADRs do protótipo .NET são históricas). Toda decisão provisória é reversível e será confrontada com o modelo do ImobGest (`../padrao-imobgest-pendente.md`).

| ADR | Título | Classificação | Situação |
|---|---|---|---|
| [0001](0001-repositorio-proprio.md) | Repositório próprio do PeopleFlow v2.1 | [DEF] (decisão do responsável, 07/10/2026) | Aceita |
| [0002](0002-runtime-provisorio.md) | Node.js LTS provisório, sem framework | [ASSUNÇÃO TÉCNICA TEMPORÁRIA] | Aceita — **não é [DEF]** |
| [0003](0003-frontend-javascript-puro.md) | Front-end em JavaScript puro e CSS, sem framework | [DEF] (v2.1, P1/D30) + fundação provisória | Aceita |
| [0004](0004-mysql-e-bancos-isolados.md) | MySQL 8.4, bancos de desenvolvimento e teste isolados, configuração por ambiente | [DEF] (MySQL) + [DECISÃO TÉCNICA] (isolamento) | Aceita |
| [0005](0005-estrategia-de-testes.md) | Estratégia de testes (unitário, MySQL real, E2E, lint, format, segredos) | [DECISÃO TÉCNICA] reversível | Aceita |
| [0006](0006-seguranca-desde-o-primeiro-commit.md) | Segurança desde o primeiro commit | [DECISÃO TÉCNICA DE SEGURANÇA] | Aceita |
