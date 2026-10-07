# ADR 0005 — Estratégia de testes

- **Classificação:** [DECISÃO TÉCNICA] reversível (bibliotecas substituíveis pelo padrão da casa)
- **Situação:** Aceita

## Camadas (executadas separadamente)
| Camada | Ferramenta provisória | Comando | O que cobre |
|---|---|---|---|
| Unitária | `node:test` (nativo, zero dependência) | `npm run test:unit` | Regras puras: configuração, trava de banco, mascaramento de log, HTTP, rotas |
| Integração | `node:test` + **MySQL 8.4 real** (Docker) + `mysql2` | `npm run test:integration` | Banco real: charset, isolamento dev × teste; depois constraints, transações, concorrência |
| E2E | **Playwright** com o Microsoft Edge instalado (canal `msedge`) | `npm run test:e2e` | Navegador real: um clique = um clique, `retries: 0`, celular 390×844, sem rolagem horizontal, sem erro de console |
| Lint | ESLint | `npm run lint` | Erros comuns, `eval` proibido |
| Formatação | Prettier | `npm run format:check` | Estilo uniforme (código, JSON, YAML) |
| Segredos | Script próprio (`scripts/secret-scan.js`) | `npm run secrets:scan` | Chaves, tokens, senhas em connection string, `.env` versionado |
| Dependências | `npm audit` | `npm run audit` | Vulnerabilidades altas ou críticas |
| Tudo | — | `npm run ci` | Sequência acima (CI local, independente de plataforma) |

## Regras
- Testes nunca usam banco de Development (trava de banco + usuários separados).
- Dados de teste sempre **sintéticos**; nenhum dado real (relatórios do Alterdata, XML do eSocial, planilhas) em teste automatizado.
- E2E: sem retry automático; falha intermitente deve aparecer. Esperas só para sincronizar o teste, nunca para mascarar falha.
- **Não portar código** dos testes .NET. Portar **cenários e critérios** (`docs/estrategia-de-testes.md` e `docs/rebaseline-v2.1/08-reuso-prototipo-dotnet.md`).
- CI de plataforma (GitHub Actions, Azure DevOps…) depende do padrão da casa: até lá, `npm run ci` é o gate.
