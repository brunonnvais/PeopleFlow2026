# Roteiro de teste — Diretoria

Organograma e primeira aprovação (Onda 1, entrega 1.1). Teste de 25 e 26/11/2026, para seguir sozinho. Áreas do piloto: TI/PROJETOS, AUTOMAÇÃO, DP e CONTÁBIL/FISCAL. Não há treinamento ao vivo.

Em cada passo: **O que fazer**, **O que deve aparecer** e **Deu certo?** (marque Sim ou Não).

## 0. Antes de começar

| | |
|---|---|
| **Endereço** | https://10.100.2.52:8443 — no Microsoft Edge ou no Google Chrome, num computador da empresa ligado à rede interna. Fora da rede da empresa o endereço não abre. |
| **Aviso do certificado** | Na primeira vez, o navegador mostra "Sua conexão não é particular". É esperado: o sistema de teste usa um certificado de teste. Clique em **Avançado** e depois em **Continuar para 10.100.2.52 (não seguro)**. |
| **Faixas no topo** | Em todas as telas aparecem duas faixas: "HOMOLOGAÇÃO — ambiente de teste" e, em vermelho, "Conexão com certificado de teste. Use só na rede interna.". É o ambiente de teste, não o definitivo. |
| **Seu acesso** | Você recebeu o e-mail "Seu acesso ao PeopleFlow" com o link para criar a sua senha. A senha é só sua: não anote neste guia nem mande por mensagem. Se não recebeu o e-mail, avise o Bruno pelo Teams. |
| **Regra de ouro** | Os dados são reais. **Aprove só o pedido que o Bruno indicar** (seção 5): ele muda apenas a lista "Aguardando" (o que falta no projeto), nunca o cadastro de uma pessoa. Qualquer outro pedido em **Para eu decidir**: não decida e avise o Bruno. O salário aparece **mascarado** neste ambiente: não é o valor real. |
| **Dúvidas** | Pelo Teams, para o Bruno, com o **número do passo** e um **print** da tela. Antes de mandar o print, cubra CPF e valores. |
| **Resultado** | Marque **Sim** ou **Não** em cada passo. Se for **Não**, anote o que apareceu no quadro do fim. |
| **Menu esperado** | Início, Aprovações, Pessoas (Colaboradores, Cadastros do RH, Emenda de feriados), Estrutura (Centros de custo, Organograma), Departamento Pessoal (Custo de pessoal · eSocial), Configurações (Matriz de aprovadores), Segurança (LGPD), Sistema (Situação do projeto) e Trocar senha |
| **Tempo previsto** | Cerca de 30 minutos |

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o endereço https://10.100.2.52:8443 (se aparecer o aviso do certificado, siga o quadro "Antes de começar") | A tela **Entrar no PeopleFlow**, com os campos **E-mail** e **Senha** | ☐ Sim ☐ Não |
| 1.2 | Digite o seu e-mail da empresa e a sua senha e clique em **Entrar** | A tela **Início** abre, com o menu à esquerda e o seu e-mail no alto à direita | ☐ Sim ☐ Não |
| 1.3 | Confira o menu à esquerda | Só aparecem as telas do seu papel (o guia diz quais) | ☐ Sim ☐ Não |

## 2. Estrutura: centros de custo

> Os centros de custo vêm do Vértice, que é o dono: aqui só se consulta. A **AUTOMAÇÃO ainda não tem centro de custo** no PeopleFlow: depende de um ajuste do DP no cadastro, em espera. Não precisa anotar.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Estrutura** › **Centros de custo** | A lista dos centros de custo do Vértice, com o total embaixo, sem botão de editar | ☐ Sim ☐ Não |
| 2.2 | Na busca, procure os centros de custo de **TI/PROJETOS**, **DP** e **CONTÁBIL/FISCAL** | Os três aparecem, com código, nome, empresa e situação. A AUTOMAÇÃO não aparece (veja o aviso acima) | ☐ Sim ☐ Não |
| 2.3 | Clique no título de uma coluna (ex.: **Nome**) | A lista é ordenada por essa coluna; clicando de novo, inverte | ☐ Sim ☐ Não |

## 3. Organograma (antes da aprovação)

> O desenho de "quem fica abaixo de quem" ainda **não foi carregado**: depende de uma decisão em aberto (P-78). Por isso, hoje a tela mostra um aviso no lugar do quadro. O que se testa aqui é o acesso e o aviso; na seção 5 você aprova o registro dessa pendência.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | No menu, abra **Estrutura** › **Organograma** | O título **Organograma**, sem mensagem de falta de permissão | ☐ Sim ☐ Não |
| 3.2 | Confira a mensagem da tela | "O organograma ainda não tem a fonte da hierarquia (quem fica abaixo de quem). Ela depende da P-78." Ainda **sem** o aviso amarelo "Aguardando: Fonte da hierarquia do organograma" | ☐ Sim ☐ Não |

## 4. Colaboradores e ficha (salário mascarado)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | No menu, abra **Pessoas** › **Colaboradores** | A lista de colaboradores, com o CPF com parte escondida e **sem** o botão **Editar** (a Diretoria só consulta) | ☐ Sim ☐ Não |
| 4.2 | Clique em **Visualizar** na linha de alguém que você conhece | A ficha: empresa, função, centro de custo e o CPF com parte escondida | ☐ Sim ☐ Não |
| 4.3 | Na ficha, procure o salário | O salário com o texto **"(mascarado na homologação)"** ao lado: é um valor de teste, não o real. Se aparecer **"—"**, o salário dessa pessoa ainda não foi carregado: anote o passo. Se aparecer um valor **sem** o texto, anote e avise o Bruno | ☐ Sim ☐ Não |

## 5. Primeira aprovação: registro de uma pendência do projeto

> Antes do teste, o Bruno (administrador) pediu a inclusão do item **"Fonte da hierarquia do organograma"** na lista "Aguardando". Quem pede não aprova: a decisão é sua. Aprovar só faz o aviso aparecer nas telas; nenhum dado de pessoa muda.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | No menu, abra **Aprovações** | A tela **Aprovações**, na aba **Para eu decidir**, com o número de pedidos ao lado de **Aprovações** no menu | ☐ Sim ☐ Não |
| 5.2 | Abra o pedido do cadastro **Aguardando** com o item **"Fonte da hierarquia do organograma"** | O pedido, com quem pediu (o Bruno), a data, o que muda (**O que falta**, **De quem**, **De onde**, **Situação: Aguardando**, tela **Organograma**) e os botões **Aprovar** e **Reprovar** | ☐ Sim ☐ Não |
| 5.3 | Confira os dados e clique em **Aprovar**; confirme em **Aprovar** | O pedido sai de **Para eu decidir**. Se algo não bater com o quadro acima, clique em **Reprovar**, escreva o motivo e avise o Bruno | ☐ Sim ☐ Não |
| 5.4 | Abra de novo **Estrutura** › **Organograma** | Agora aparece o aviso amarelo **"Aguardando: Fonte da hierarquia do organograma"**, com de quem e de onde, acima da mensagem do passo 3.2 | ☐ Sim ☐ Não |
| 5.5 | No menu, abra **Sistema** › **Situação do projeto** | Na lista **Aguardando**, o item novo, junto com os que já existiam | ☐ Sim ☐ Não |

## 6. Sair

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | Clique em **Sair**, no alto à direita | Volta para a tela **Entrar no PeopleFlow** | ☐ Sim ☐ Não |

## Para a equipe (preparação; não é passo do teste)

| | |
|---|---|
| **Antes do teste** | Cópia de segurança (copia-agora e testar-restauracao) antes do primeiro acesso e depois do último dia, sem uso de tela nos 10 minutos anteriores. |
| **Usuário do diretor** | Conta no grupo **DIRETORIA**, criada pela tela com aprovação. Conferir em **Segurança** › **Usuários** que ela existe e está ativa. Reenviar o e-mail de acesso no dia 24/11 ou 25/11 (o link vale 24 horas). O e-mail de acesso tem de ser o corporativo individual dele. |
| **Grupo DIRETORIA** | Com as permissões da semente (lista de colaboradores só para ver, salário × ver, centros de custo, organograma, aprovar a lista "Aguardando", LGPD e custo de pessoal só para ver). O diretor **não** deve estar no grupo ADMIN. |
| **Pedido pendente para ele** | O Bruno (ADMIN), pela tela, em **Pessoas** › **Cadastros do RH** › **Aguardando** › **Novo item**: **O que falta:** "Fonte da hierarquia do organograma"; **De quem:** "RH e Diretoria"; **De onde:** "decisão em aberto P-78"; **Situação:** Aguardando; **Telas:** Organograma; **Enviar para aprovação**. Pedir às outras pessoas da DIRETORIA que **não** decidam esse pedido antes do teste. |
| **Máscara do salário** | Ligada no 8443 desde 23/11 (checkpoint/1.2.6-mascara). Só o salário do cadastro é mascarado; o custo de pessoal continua real e cifrado. |
| **Depende de terceiros** | **P-78** (fonte da hierarquia do organograma): sem ela, o quadro em cascata não aparece. **Centro de custo da AUTOMAÇÃO**: depende do DP preencher o departamento 0217 no DE → PARA. **Salário na ficha**: só aparece para quem já veio na carga da folha com salário. |
| **Depois do teste** | As anotações viram correção de 27/11 a 03/12; o aceite da Onda 1 é em 04/12. |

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
