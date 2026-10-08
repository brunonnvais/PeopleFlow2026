# ADR 0007 — Adoção do padrão da casa (ImobGest): Express, Prisma com MySQL e padrão visual em JavaScript puro

- **Classificação:** [DECISÃO TÉCNICA] (padrão da casa) + decisões do responsável F-01 a F-03 (`../decisoes-em-aberto.md`, seção F)
- **Situação:** Aceita na M0-A2 (08/10/2026). Substitui a ADR 0002 no que diz respeito a framework e acesso a dados.
- **Fontes:** `../padrao-casa/` (guia visual do ImobGest e respostas da Priscila); classificação em `../padrao-imobgest-pendente.md`.

## Decisão
| Tema | Adotado | Observação |
|---|---|---|
| Servidor HTTP | **Express 5.2.1** | Padrão da casa (versão não informada; adotada a estável atual). Comportamento da fundação preservado (cabeçalhos, correlação, erro genérico, log sem query string) |
| Acesso a dados | **Prisma Client 6.19.1** (mesma versão da casa) com **MySQL** | A casa usa SQL Server; a v2.1 fixa MySQL (DV-R13). Adaptadores Prisma implementam as portas do núcleo; os repositórios em memória ficam para os testes rápidos |
| Migrations | **Migrations do Prisma** (`prisma migrate deploy`), SQL revisado | Triggers escritos à mão: auditoria append-only e `system_key` imutável |
| Transação | Prisma interativa, **SERIALIZABLE**, reaproveitada quando aninhada | Conflito de serialização vira `ConcurrencyError` (falha segura). Resolve T-04 |
| Front-end | **JavaScript puro + CSS reproduzindo o guia visual** (opção A, F-02) | React/MUI não adotados (DV-R12). Tema escuro, tokens da seção 19 do guia |
| Autenticação | Login próprio (F-01) com JWT em cookie HttpOnly (F-03) | **Ainda não implementada** (etapa seguinte) |

## Segurança da cadeia de dependências
- `npm audit` apontou 4 vulnerabilidades altas em dependências transitivas da CLI do Prisma (`deepmerge-ts` < 8, `effect` < 3.20), usada só em desenvolvimento/migrations. Corrigido com `overrides` no `package.json` (`deepmerge-ts` 8.0.2, `effect` 3.22.2); a CLI foi validada (`validate`, `generate`, `migrate deploy/status`). Rever os overrides a cada atualização do Prisma.
- Scripts de instalação liberados (`allowScripts`) **somente** para `prisma`, `@prisma/engines` e `@prisma/client` (download dos engines oficiais).

## Consequências
- `npm run db:migrate` aplica as migrations no banco do `PF_ENV` configurado, pela trava de banco; a URL nunca vai para o Git.
- Testes de integração criam bancos descartáveis `pf_test_*`, aplicam as migrations e rodam a mesma suíte de contrato dos repositórios em memória.
- Implantação: criar triggers com binlog ligado exige `SUPER` ou `log_bin_trust_function_creators` (`../../db/README.md`).
- Continuam **[PENDENTE — PADRÃO DA CASA]**: versão do Node, logs/observabilidade, convenções de lint, testes/E2E da casa, CORS/CSRF/limite de requisições, formato de erro/paginação da API.
