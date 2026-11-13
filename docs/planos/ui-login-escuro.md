# ui-login-escuro — Coluna do login no escuro (ajuste aprovado pelo Bruno, 13/11/2026)

> Branch `ui-login-escuro`, a partir da `main` (`checkpoint/1.2.2-ui-login`, a versão do 8443). Sem merge, sem push e sem
> subir no 8443. Referência: `prototipo-login-escuro.html`, opção "transição = escuro" (protótipo, fora do repositório).

## Escopo

- Só a apresentação da coluna do login.
- Não mudam: a arte animada da esquerda, a autenticação, a trilha de logins e as mensagens do servidor.

## O que mudou

| Arquivo | Mudança |
|---|---|
| `src/web/css/tokens.css` | Tokens `--pf-entrada-*` do login escuro: gradiente da coluna (`#091119 → #0c1820 → #12222b`, com o brilho verde-água a 10%), a versão vertical para o celular, a transição na borda da arte e as cores do formulário. |
| `src/web/css/base.css` | Coluna do login com o gradiente escuro. Faixa de transição de 120 px na borda direita da arte, terminando exatamente em `#091119`; no celular, na borda de baixo. Foco em verde-água, link em verde-água, erro `#3b1f22`/`#fca5a5`. O selo saiu. |
| `src/web/js/pages/login.js` e `src/web/js/app.js` | Saíram o selo "HOMOLOGAÇÃO" e o atributo `data-faixa` que o ligava. As faixas de homologação e do certificado, no topo, continuam. |

## Decisões de apresentação [DECISÃO TÉCNICA]

- **Sem emenda:** a arte tem um gradiente de 160° e um brilho a 80% da largura, então a cor da borda direita varia com a
  altura. A faixa de transição faz a borda terminar sempre em `#091119`, a cor em que o login começa.
  - Medida por pixel com a arte parada: no máximo 1 ponto (de 255) de diferença em 1440 e 1920 px; 0 em 390 px.
  - Em telas muito largas, a borda direita da arte fica um pouco mais escura antes do login (degradê suave, sem linha), e
    o cartão do organograma, na borda, aparece esmaecido.
- **Duas cores do pedido não passam no contraste AA** e foram trocadas pelo tom mais próximo que passa:
  - botão "Entrar": `#1e8a73` com texto branco dá 4,26:1 (AA pede 4,5:1 em 15 px); fica `#1e7f6b`, o verde atual
    (4,88:1);
  - borda do campo: `#3c4f63` dá cerca de 2:1 sobre o fundo (WCAG 1.4.11 pede 3:1); fica `#5b7086` (3,2:1 sobre o ponto
    mais claro do fundo).
- **Placeholder** `#8a98a8` (cerca de 6:1 sobre o campo).
- **Celular:** o brilho verde-água do login começa abaixo da borda de cima, para a fronteira com a apresentação ficar sem
  degrau.

## Testes

- **`tests/e2e/u-login-v2.spec.js`:**
  - 2: cores novas do erro;
  - 8: contraste AA de textos, texto digitado, placeholder, botão e borda do campo;
  - 11: homologação com as duas faixas e sem selo, com prints com e sem erro em 1440, 1920 e 390 px;
  - 12: fora da homologação, nem faixa nem selo;
  - 17 (novo): emenda medida por pixel em 1440, 1920 e 390 px.
- **`foundation.spec.js` e `t-tema.spec.js`:** o fundo do login agora é `rgb(9, 17, 25)`.
- **`t-tema-contraste.test.js`:** pares do login escuro.

## Divisão em diagonal (aprovada pelo Bruno, 13/11; substitui a divisão reta acima)

Referência: `prototipo-login-diagonal.html` (fora do repositório).

- **Fundo único** em `.pf-entrada`: brilho a 52% 45% sobre o gradiente de 160° (`--pf-entrada-fundo`). As colunas não têm
  mais fundo próprio, e a faixa de transição na borda da arte saiu.
- **A arte não é cortada:** largura da coluna + 360 px, mesmo viewBox e enquadramento; passa por baixo do login.
- **Véu diagonal** (`.pf-entrada::before`, `--pf-entrada-veu-diagonal`): estático, cobre a tela toda, com o brilho
  verde-água atrás do formulário. A parada de 57% cruza a base perto de 38–40% da largura e o topo perto de 79–81%
  (1440 e 1920 px).
- **Ordem das camadas:** fundo → arte (z 0) → véu (z 1) → conteúdo (z 2). O texto e o formulário nunca ficam atrás da
  arte (E2E 18 confere pelo ponto do meio do título, do título do login e do botão).
- **Celular:** o véu desce na vertical. A arte some aos poucos na borda de baixo da apresentação (máscara estática), sem
  corte seco onde o login começa.
- **As cores do formulário continuam as do ajuste anterior.** O pedido repetiu `#1e8a73` no botão e `#3c4f63` na borda;
  ficam `#1e7f6b` e `#5b7086`, pelo contraste AA (ver acima).
- **Desempenho (Edge comum, 20 s, 13/11):**
  - aba visível: de 26% a 33% de um núcleo (antes, de 25% a 31%). A arte mais larga redesenha uma área maior;
  - aba escondida: perto de zero.
  - O véu tem camada de composição própria, então a animação por baixo não o redesenha.
- **Visual:** em 1440 px, o cartão grande da arte passa atrás do título "Entrar no PeopleFlow". O título fica por cima e
  legível. No protótipo a coluna da arte tem cerca de 1.000 px (aqui, 55% = 792 px).
- **Testes:**
  - E2E 17: fronteira sem degrau, pela diferença média ≤ 3 entre os pixels vizinhos;
  - E2E 18: ordem das camadas, arte + 360 px, véu estático e diagonal no lugar;
  - `foundation`: o fundo está na tela, e o login fica transparente.
