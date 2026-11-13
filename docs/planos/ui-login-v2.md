# ui-login-v2 — Nova tela de login (aprovada pelo Bruno, 13/11/2026)

> Branch `ui-login-v2`, a partir da `main`. Sem merge, sem push e sem subir no 8443. Só a tela de login: o resto do sistema
> não muda.

## Escopo

- **Muda só a apresentação.** Continuam iguais:
  - a autenticação e a trilha de logins (1.1-login-trilha);
  - as mensagens de erro, que vêm do servidor, e o aviso de campo vazio ("Informe usuário e senha.");
  - o fluxo "Esqueci a senha".
- **Referência visual:** `prototipo-login-aprovado.html` (protótipo, só para consulta; fora do repositório).

## O que mudou

| Arquivo | Mudança |
|---|---|
| `src/web/js/pages/login.js` | Tela cheia em duas colunas: apresentação (escura) e acesso (claro). Rótulos "E-mail" e "Senha" (com o olho que já existia), botão "Entrar" / "Entrando…" com ícone, ajuda com "Recuperar senha" (`/esqueci-senha`) e ramal 6422, selo "HOMOLOGAÇÃO". O título da página (h1) é "Entrar no PeopleFlow"; o da apresentação é h2. |
| `src/web/js/app.js` | `body[data-page]` com a tela atual; `html[data-faixa]` com a mesma resposta de `/api/ambiente` que liga a faixa da homologação (b10). O selo aparece só com ela. |
| `src/web/css/tokens.css` | Tokens `--pf-entrada-*`, iguais nos dois temas: o login não segue o tema claro/escuro. |
| `src/web/css/base.css` | Bloco do login novo e a fonte Inter. Saíram as regras sem uso do cartão antigo (logo, links). O cartão continua no "Esqueci a senha" e no "Redefinir senha". |
| `src/web/fonts/` | Inter 400/600/700, subconjunto latino, de `@fontsource/inter` 5.3.0, com a licença `OFL-Inter.txt`. Sora já estava. Nada vem do Google Fonts. |

## Decisões de apresentação [DECISÃO TÉCNICA]

- **Borda do campo:** o Aço da casa (#7a8a96, 3,56:1 sobre o branco) no lugar do #c3ccd6 do protótipo, que dá 1,6:1 e fica
  abaixo dos 3:1 que a WCAG pede para a borda de um campo. A borda com erro é #d9573b, como no pedido.
- **Anel de foco:** verde-água (#5CCFB2) entre duas linhas escuras (#155e4f). Sozinho, o verde-água não chega a 3:1 sobre o
  fundo claro.
- **Campo de e-mail:** continua `type="text"`, com `inputmode="email"` (teclado de e-mail no celular). Assim, o que o
  servidor aceita como login não muda.
- **Logo:** o do kit para fundo escuro (`peopleflow-logo-horizontal-compacto-escuro.svg`), com a marca, "People" em branco e
  "Flow" em verde-água. Usa os tons do kit (#F26B4F e #5ED3C0), quase iguais aos do protótipo (#F26A3E e #5CCFB2).
- **Botão de tema:** saiu do login, que tem visual próprio. Continua no "Esqueci a senha", no "Redefinir senha", no cabeçalho
  e no menu. A escolha do tema continua valendo depois de entrar.
- **Faixa da homologação (b10):** continua no topo de todas as telas, inclusive o login. O selo é a mais.
- **Celular (até 64rem):** empilha. A apresentação fica compacta (logo, chamada e título) e o texto, os três fluxos e o rodapé
  ficam só na tela larga.

## Testes

- **E2E novo `tests/e2e/u-login-v2.spec.js`:**
  - entrar;
  - senha errada (com um login inexistente, para não somar falhas num usuário de teste);
  - campo vazio;
  - mostrar senha;
  - "Recuperar senha";
  - "Entrando…";
  - teclado e foco;
  - contraste AA;
  - layout em 1440 px e em 390 px;
  - selo ligado e desligado.
  - Os prints vão para `test-results/ui-login-v2/`, fora do Git.
- **Ajustados:**
  - os seletores do login em 35 arquivos E2E ("E-mail" e "Entrar");
  - `foundation.spec.js` (identidade do login novo);
  - `b10-homologacao.spec.js` (`.pf-entrada` no lugar do cartão);
  - `t-tema.spec.js` (o botão de tema é testado no "Esqueci a senha"; o novo teste 7 confere que o login fica igual nos dois
    temas).
- **Unidade (`t-tema-contraste.test.js`):**
  - pares de contraste do login;
  - T-TC-006: os tokens do login não mudam no tema claro.
