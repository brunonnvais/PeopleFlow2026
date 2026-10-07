# ADR 0004 — MySQL 8.4, bancos de desenvolvimento e teste isolados, configuração por ambiente

- **Classificação:** MySQL = [DEF] (v2.1, P1/D30). Isolamento e configuração = [DECISÃO TÉCNICA]. Acesso a dados e migrations = **[PENDÊNCIA TÉCNICA — MODELO A SER FORNECIDO PELA PRISCILA]**
- **Situação:** Aceita

## Decisão
- MySQL 8.4 local em Docker (`docker-compose.yml`, porta **3310**, só em `127.0.0.1`).
- Dois bancos e **dois usuários**: `peopleflow_dev` / `peopleflow_dev` e `peopleflow_test` / `peopleflow_test`. O usuário de teste só acessa o banco de teste e bancos descartáveis `pf_test_*` — não enxerga o de desenvolvimento (provado por teste de integração).
- Configuração **somente por variáveis de ambiente** (`PF_ENV`, `PF_HTTP_PORT`, `PF_DB_*`, `PF_TEST_DB_*`); `.env` local nunca versionado; `.env.example` sem valores.
- **Trava de banco por ambiente** (`src/server/db-guard.js`): `PF_ENV=test` exige banco de teste explícito (`pf_test_*`, `pf_it_*`, `pf_e2e_*` ou `*_test`); Development/Produção não usam banco de teste; Produção não usa `*_dev`. A verificação acontece antes de qualquer conexão, migration ou seed.
- **Não escolhido**: driver/query builder/ORM da aplicação e ferramenta de migrations (dependem do padrão da casa). `mysql2` existe só como dependência de teste.

## Consequências
- Na M0-A2, o acesso a dados e as migrations seguirão o modelo do ImobGest; a trava de banco continua obrigatória.
- Scripts SQL do protótipo (triggers append-only da auditoria e usuário de menor privilégio) servirão de referência quando o F37 for implementado.
