# Fluxo de branches

> Vale a partir de 16/11/2026. Repositório: GitHub `brunonnvais/PeopleFlow2026` (privado).

## Branches fixas

| Branch | O que é | Como recebe mudança |
|---|---|---|
| `main` | O que está aprovado e no 8443. | Só por merge da `develop` ou de uma correção urgente, com revisão e o "pode mergear" do Bruno. Nunca por push direto. |
| `develop` | Integração do que está em andamento. | Só por pull request revisado de uma branch `feature/` ou `fix/`. Nunca por push direto. |

## Trabalho novo

- Todo trabalho novo sai da `develop`:
  - `feature/<assunto>` para funcionalidade ou ajuste;
  - `fix/<assunto>` para correção.
- Use só `feature/`, nunca `feat/`. O `<assunto>` vai em minúsculas e com hífen (ex.: `feature/f02-faixas-salariais`).
- Volta para a `develop` por pull request revisado.
- **Correção urgente:** `fix/<assunto>` sai da `main`. Volta para a `main` (revisão + "pode mergear") e, em seguida, para a `develop`.

## Versões no 8443

- Uma tag `checkpoint/<versão>` na `main` marca o que sobe no 8443 (ex.: `checkpoint/1.2.2-ui-login-diagonal`).
- O pacote do TI é montado a partir da tag: `node scripts/montar-pacote-ti.js --versao <tag>`.

## Regras de todo commit

- Nada de dado real, chave ou `.env` em commit:
  - dado real fica fora do repositório;
  - os testes usam só dados fictícios;
  - `npm run secrets:scan` confere.
- Antes de abrir o pull request, a CI local tem de passar inteira: `npm run ci` (lint, formato, varredura de segredos,
  testes de unidade, integração e E2E, auditoria).

## Branches antigas

- As branches anteriores a este fluxo ficam como histórico: `1.1-*`, `1.2*`, `ui-login-*`, `feat/*` e `docs/*`.
- Não criar branches novas nesses formatos.
