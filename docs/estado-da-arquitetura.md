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
- Não iniciar F35, F36, F37, F38, F39, F40, F41.
- Não criar arquitetura adicional para antecipar o padrão do ImobGest.
- Não instalar frameworks por conveniência.
- Não fazer mudanças estruturais.

## Próximo passo: M0-A2 — aderência ao padrão da casa
Quando o material da Priscila chegar, cada item de `padrao-imobgest-pendente.md` será classificado como **ADOTAR**, **ADAPTAR**, **NÃO SE APLICA**, **NÃO RECOMENDADO** ou **PRECISA DE DECISÃO**. O PeopleFlow continua em repositório próprio; não é necessário acesso ao repositório inteiro do ImobGest se o material for suficiente.
