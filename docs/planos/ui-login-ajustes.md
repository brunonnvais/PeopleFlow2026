# ui-login-ajustes — Arte até a borda da tela e faixa da homologação no celular (pedido do Bruno, 16/11/2026)

> Branch `ui-login-ajustes`, a partir da `main` (`4425b11`). Sem merge. Só apresentação: a autenticação, a trilha de logins,
> as mensagens do servidor e o fluxo "Esqueci a senha" não mudam.

## O que mudou

| Arquivo | Mudança |
|---|---|
| `src/web/css/base.css` | `.pf-arte { overflow: visible }`: o SVG da arte desenha além da caixa (coluna + 360 px); quem recorta é a tela (`.pf-entrada`, `overflow: hidden`). Faixa da homologação: o texto termina em "…" se faltar espaço e, no celular (até 48rem), some o trecho "— ambiente de teste" e a letra fica um pouco menor. |
| `src/web/js/components/login-art.js` | As curvas da camada parada e as trilhas de pontos seguem para a direita (até x = 1500 do viewBox). As luzes que correm ficam no caminho de antes, para não mudar o ritmo delas na parte visível. |
| `src/web/js/app.js` | A faixa é montada em partes (nome, detalhe, versão). O texto inteiro continua no DOM e no `title`. |

## Decisões [DECISÃO TÉCNICA]

- **Mesmo enquadramento e mesma escala da arte:**
  - a caixa e o `preserveAspectRatio` não mudaram, então nada se desloca em 1440 px;
  - o que antes era cortado na borda da caixa (o cartão do organograma, a órbita, o ponto laranja e as curvas) agora aparece inteiro e segue até a borda da tela.
- **O véu diagonal não mudou:** continua por cima, cobrindo a direita.
- **A altura da faixa não muda** (32 + 28 px, usada no deslocamento de todas as telas):
  - por isso a faixa encurta o texto em vez de quebrar a linha;
  - no celular aparece "HOMOLOGAÇÃO · versão …".

## Testes

- **E2E 19** (1440, 1920 e 2560 px):
  - as duas camadas da arte desenham fora da caixa;
  - a caixa termina antes da borda, mas o desenho chega até ela (geometria do SVG convertida em pixels da tela);
  - não há rolagem horizontal, e o véu diagonal continua.
- **E2E 20** (390 e 1440 px):
  - o texto da faixa fica dentro da tela;
  - o texto inteiro continua no DOM e no `title`;
  - o trecho "— ambiente de teste" só some no celular;
  - não há rolagem horizontal;
  - gera prints.
