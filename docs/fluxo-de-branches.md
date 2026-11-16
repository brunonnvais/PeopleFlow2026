# Fluxo de branches

> Vale a partir de 16/11/2026. Repositório: GitHub `brunonnvais/PeopleFlow2026` (privado).

## Branches fixas

| Branch | O que é | Como recebe mudança |
|---|---|---|
| `main` | O que está aprovado e no 8443. | Só por merge da `develop` ou de uma correção urgente, depois do "Pode mergear" do Bruno. Nunca por push direto. |
| `develop` | Integração do que está em andamento. | Só por merge de uma branch `feature/` ou `fix/`, depois do "Pode mergear" do Bruno. Nunca por push direto. |

## Trabalho novo

- Todo trabalho novo sai da `develop`:
  - `feature/<assunto>` para funcionalidade ou ajuste;
  - `fix/<assunto>` para correção.
- Use só `feature/`, nunca `feat/`. O `<assunto>` vai em minúsculas e com hífen (ex.: `feature/f02-faixas-salariais`).
- Volta para a `develop` por pull request (ou merge local), depois do "Pode mergear" do Bruno.
- **Correção urgente:** `fix/<assunto>` sai da `main`. Volta para a `main` ("Pode mergear" do Bruno) e, em seguida, para a `develop`.

## Regra sem proteção técnica

O plano gratuito do GitHub não permite proteger as branches de um repositório privado. Por isso, o que segue é um
combinado, não uma trava do GitHub:

- Ninguém faz push direto na `main` nem na `develop`. Isso vale para todos, inclusive o Bruno e a IA.
- Cada branch nova (`feature/` ou `fix/`) é enviada ao GitHub e ganha um pull request para a `develop`.
- **Quem libera o merge é só o Bruno**, com o "Pode mergear":
  - vale para a `develop` e para a `main`;
  - o merge pode ser feito pelo pull request ou localmente, depois da liberação.
  - "Push direto" é enviar commit para a `main` ou a `develop` sem essa liberação. Enviar o resultado de um merge local já
    liberado é permitido.
- **O Thiago é revisor consultivo:**
  - acompanha a `develop` e manda sugestões de melhoria ao Bruno (issue no GitHub ou Teams);
  - não aprova pull request e não trava merge;
  - o acesso foi dado com o conhecimento do Tadeu.
- Ninguém usa `push --force` na `main` nem na `develop`, e ninguém apaga essas duas branches.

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
