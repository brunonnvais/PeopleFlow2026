# Padrão visual do PeopleFlow

**Identidade:** o padrão aprovado em 13/11/2026, entregue com a tela de login nova (ui-login-v2).
- **Cores:** os tokens de `src/web/css/tokens.css`, com tema escuro por padrão e tema claro.
- **Fontes:** a fonte da marca e a Inter embutida.
- **Logo:** o logo do kit, numa versão para cada fundo.

Toda tela nova usa esses tokens. Nenhuma cor ou fonte vem de uma referência externa: os exemplos que o Tadeu manda são referência de **estrutura** e **comportamento**, não de cor.

## 1. Nada sobreposto em qualquer zoom ou tela (Tadeu, 26/11/2026)

**Regra:** nenhuma tela pode ter elementos sobrepostos, deslocados ou cortados.
- **Zoom:** de 67% a 150%.
- **Larguras:** 375, 768, 1.280, 1.366, 1.600 e 1.920 px.

O zoom do navegador só muda a largura da janela em CSS (largura ÷ zoom).

**Como ficou:**
- **Caixas de confirmação** (Perguntar, Aprovar, Reprovar, Revisar, Reenviar acesso, Desligar, Inativar e as demais):
  - abrem **no fluxo da página, logo abaixo do botão, dentro do mesmo cartão** (`components/inline-dialog.js`);
  - não ficam mais centralizadas na janela;
  - Esc fecha, e o foco volta ao botão.
- **Duas caixas ficam por cima da tela, de propósito:**
  - a ficha da área do organograma provisório, porque a referência do Tadeu é assim;
  - a lista de pessoas de uma caixa do organograma automático.
- **Listas (F38):** em qualquer largura do computador, a tabela que não cabe vira cartões, como no celular. Antes isso só valia de 769 a 1.280 px, e acima disso a coluna "Ações" fixa cobria as últimas colunas.
- **Cartões das listas:** o rótulo e o valor quebram linha quando não cabem lado a lado.
- **Busca das listas:** o botão "Filtrar" desce para a linha de baixo em vez de sair da tela.
- **Header abaixo de 360 px em CSS** (375 px a 125% ou 150%): mostra só o símbolo do PeopleFlow e esconde o nome do usuário, para o "Sair" caber.

**Teste:** `tests/e2e/z-zoom-larguras.spec.js`.
- **Telas abertas:** as principais, a caixa de "Perguntar" aberta, o organograma provisório expandido e o menu do celular.
- **Combinações:** as 6 larguras em 8 zooms (67, 75, 80, 90, 100, 110, 125 e 150%).
- **O teste falha se:**
  - a página rolar para o lado;
  - um elemento ficar fora da tela, salvo dentro de uma caixa com rolagem própria, como uma tabela larga ou o organograma;
  - dois elementos se sobrepuserem;
  - o texto não couber no botão ou no rótulo;
  - a caixa de "Perguntar" sair do cartão ou se afastar do botão.

**Toda tela nova entra nesse teste.**

## 2. Ficha em blocos (Tadeu, 26/11/2026)

**Referência de estrutura:** `referencia-tadeu-layout-formulario (VERT_REF-153).html`, fora do Git. As cores e as fontes continuam as do PeopleFlow.

- **Blocos:** um cartão por assunto (`components/record-blocks.js`), com título e um texto de ajuda curto no fim.
- **Grade:** os campos ficam numa grade de 12 colunas. As larguras são: curto 3, médio 4, metade 6, longo 8 e linha inteira 12.
- **Campo:** caixa contornada, com o rótulo sobre a borda (rótulo flutuante).
- **Chips:** situação e regime aparecem como chip.
- **Cores dos chips de situação:** verde para Ativo, amarelo para Afastado e vermelho para Desligado. A cor nunca vem sozinha: o texto do chip diz a situação.
- **Ações:**
  - visualizar: no topo, à direita, visíveis sem rolar (Voltar, Editar e Desligar; ajuste da prévia de 26/11);
  - editar e novo: no rodapé (Cancelar e Gravar).
- **Visualizar:** os mesmos blocos, só leitura. Remuneração e Situação ficam lado a lado; sem a permissão de ver o salário, o bloco Remuneração não aparece (o servidor nem manda o campo).
- **Editar e novo:** os mesmos blocos e larguras; a dica fica embaixo da caixa, para as caixas da mesma linha ficarem alinhadas.
- **Padrão de formulário (Bruno, 08/12; por enquanto só na tela Colaborador, as outras na 1.2.11):**
  - caixa contornada com o rótulo sobre a borda, sempre em cima (não some ao digitar);
  - foco: borda azul de foco e rótulo em destaque;
  - erro: rótulo e mensagem em vermelho, mensagem embaixo da caixa, resumo no topo com link para o campo;
  - ações à direita: Cancelar e o botão principal.
- **Menu lateral (computador):** a faixa do menu vai até o fim da página, também nas páginas mais altas que a janela.
- **Celular:**
  - abaixo de 960 px, a grade cai para 2 colunas;
  - abaixo de 600 px, cai para 1 coluna;
  - o menu lateral já recolhe abaixo de 1.024 px.
- **Situação em 08/12:** a ficha do colaborador está em blocos nos modos visualizar, editar e novo, com os 4 ajustes da prévia de 26/11. Teste: `tests/e2e/h-ficha-blocos.spec.js`.

## 3. Organograma provisório (Tadeu, 26/11/2026)

**Referência de comportamento:** `organograma-tadeu-26-11 (provisorio).html`, fora do Git.
- **Cores:** a paleta do organograma do PeopleFlow (`--pf-org-1` a `--pf-org-5`).
- **Tradução das cores da referência:** vermelho vira coral, azul vira azul, verde vira água, laranja vira âmbar e cinza vira aço.
- **Área de apoio:** borda tracejada.
- **Abaixo de 720 px:** o organograma vira uma lista recuada.
