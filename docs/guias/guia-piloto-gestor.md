# Guia do piloto — Gestor

Áreas do piloto: TI/PROJETOS, AUTOMAÇÃO, DP e CONTÁBIL/FISCAL. Guia para seguir sozinho, em 17/11/2026. Não há treinamento ao vivo.

Em cada passo: **O que fazer**, **O que deve aparecer** e **Deu certo?** (marque Sim ou Não).

## 0. Antes de começar

| | |
|---|---|
| **Endereço** | https://10.100.2.52:8443 — no Microsoft Edge ou no Google Chrome, num computador da empresa ligado à rede interna. Fora da rede da empresa o endereço não abre. |
| **Aviso do certificado** | Na primeira vez, o navegador mostra "Sua conexão não é particular". É esperado: o sistema de teste usa um certificado de teste. Clique em **Avançado** e depois em **Continuar para 10.100.2.52 (não seguro)**. |
| **Faixas no topo** | Em todas as telas aparecem duas faixas: "HOMOLOGAÇÃO — ambiente de teste" e, em vermelho, "Conexão com certificado de teste. Use só na rede interna.". É o ambiente de teste, não o definitivo. |
| **Seu acesso** | Você recebeu o e-mail "Seu acesso ao PeopleFlow" com o link para criar a sua senha. A senha é só sua: não anote neste guia nem mande por mensagem. Se não recebeu o e-mail, avise o Bruno pelo Teams. |
| **Regra de ouro** | Os dados são reais. **Não aprove pedidos de alteração de cadastro.** Quando o guia mandar decidir um desses pedidos, clique em **Reprovar** e escreva o motivo: **"teste do fluxo — dado real não muda"**. O custo de pessoal é diferente: aprovar não altera dado, só libera a competência (o guia do DP explica). |
| **Dúvidas** | Pelo Teams, para o Bruno, com o **número do passo** e um **print** da tela. Antes de mandar o print, cubra CPF e valores. |
| **Resultado** | Marque **Sim** ou **Não** em cada passo. Se for **Não**, anote o que apareceu no quadro do fim. |
| **Menu esperado** | Início, Aprovações, Pessoas (Colaboradores), Estrutura (Organograma) e Trocar senha |
| **Tempo previsto** | Cerca de 30 minutos |

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o endereço https://10.100.2.52:8443 (se aparecer o aviso do certificado, siga o quadro "Antes de começar") | A tela **Entrar no PeopleFlow**, com os campos **E-mail** e **Senha** | ☐ Sim ☐ Não |
| 1.2 | Digite o seu e-mail da empresa e a sua senha e clique em **Entrar** | A tela **Início** abre, com o menu à esquerda e o seu e-mail no alto à direita | ☐ Sim ☐ Não |
| 1.3 | Confira o menu à esquerda | Só aparecem as telas do seu papel (o guia diz quais) | ☐ Sim ☐ Não |

## 2. A sua equipe

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Pessoas** › **Colaboradores** | A lista com os colaboradores das áreas do piloto (TI/PROJETOS, AUTOMAÇÃO, DP e CONTÁBIL/FISCAL). Pessoas de outras áreas não aparecem. **Por enquanto, a AUTOMAÇÃO ainda não aparece**: ela depende de um ajuste do DP no cadastro, em espera. Não precisa anotar | ☐ Sim ☐ Não |
| 2.2 | No campo de busca, digite o nome de alguém da sua equipe | A lista mostra só quem tem esse nome | ☐ Sim ☐ Não |
| 2.3 | Clique em **Visualizar** na linha dessa pessoa | A ficha do colaborador: empresa, função, centro de custo e o CPF com parte escondida | ☐ Sim ☐ Não |
| 2.4 | Na ficha, procure o salário | O salário aparece, porque você está no grupo de quem vê salário. Anote no quadro do fim se ele **não** aparecer | ☐ Sim ☐ Não |
| 2.5 | Volte para **Colaboradores** e clique no título de uma coluna (ex.: **Nome**) | A lista é ordenada por essa coluna; clicando de novo, inverte | ☐ Sim ☐ Não |

## 3. Organograma

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | No menu, abra **Estrutura** › **Organograma** | O quadro em cascata, com o texto "Cada pessoa fica abaixo do gestor do centro de custo dela". **Você aparece numa das caixas do topo**, com o seu nome e a sua função | ☐ Sim ☐ Não |
| 3.2 | Clique no **+** da sua caixa | Abaixo de você, as pessoas dos centros de custo em que você é gestor, com nome e função. **Hoje aparece só CONTÁBIL/FISCAL**: TI/PROJETOS, DP e AUTOMAÇÃO entram quando o DP ligar os departamentos delas no DE → PARA (em espera). Não precisa anotar | ☐ Sim ☐ Não |
| 3.3 | Confira o aviso acima do quadro | "… colaboradores ativos ficam fora do quadro": são pessoas de centros de custo que ainda não têm gestor carregado. É esperado | ☐ Sim ☐ Não |

## 4. Aprovações: reprovar um pedido de teste

> Só faça este passo se o Bruno avisar pelo Teams que há um pedido de teste para você. Não decida nenhum outro pedido.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | No menu, abra **Aprovações** | A tela **Aprovações**, na aba **Para eu decidir** (pode estar vazia) | ☐ Sim ☐ Não |
| 4.2 | Abra o pedido de teste que o Bruno indicou | O pedido, com o que muda e os botões **Aprovar** e **Reprovar** | ☐ Sim ☐ Não |
| 4.3 | Clique em **Reprovar**. No campo **Motivo da reprovação**, escreva **"teste do fluxo — dado real não muda"** e confirme em **Reprovar** | O pedido sai de **Para eu decidir** e fica como reprovado. Nada muda no cadastro | ☐ Sim ☐ Não |
| 4.4 | Abra **Minhas solicitações** | Os pedidos que você mesmo enviou (pode estar vazia) | ☐ Sim ☐ Não |

## 5. Sair

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | Clique em **Sair**, no alto à direita | Volta para a tela **Entrar no PeopleFlow** | ☐ Sim ☐ Não |

## Anotações

| Passo | O que apareceu / dúvida |
|---|---|
| | |
| | |
| | |
| | |
| | |
| | |
| | |
| | |
