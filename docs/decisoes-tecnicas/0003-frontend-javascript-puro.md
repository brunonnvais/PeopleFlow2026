# ADR 0003 — Front-end em JavaScript puro e CSS, sem framework

- **Classificação:** [DEF] pela v2.1 (P1/D30: "JavaScript puro (sem framework) com CSS"); a fundação concreta é provisória
- **Situação:** Aceita

## Decisão
- Sem React, Vue, Angular, Svelte ou similares. Módulos ES nativos, CSS próprio, HTML semântico.
- Fundação mínima: página única com navegação por URL (History API, links reais), título por tela, página "não encontrado", componentes simples (criação segura de elementos via `textContent`, estados carregando/vazio/erro/negado/não encontrado), CSS responsivo (mobile-first, P2) e acessível (link "ir para o conteúdo", foco visível, alvos de toque de 44px).
- **Não** há biblioteca visual própria sofisticada: tokens e estilos são provisórios e serão substituídos pelos componentes/padrões do ImobGest (M0-A2).
- Lições do protótipo aplicadas desde já: estado navegável na URL; nada clicável sem comportamento; "não encontrado" com caminho útil; título sem dado sensível.

## Consequências
- Telas futuras devem usar a biblioteca da casa assim que ela chegar; até lá, apenas o mínimo.
