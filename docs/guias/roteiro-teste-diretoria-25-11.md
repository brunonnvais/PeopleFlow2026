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

## 3. Organograma

> Regra decidida pela Diretoria (19/10): **cada pessoa fica abaixo do gestor do centro de custo dela**. Hoje o quadro tem as áreas cujo centro de custo e gestor já foram carregados: o **gestor das áreas do piloto**, com **CONTÁBIL/FISCAL**, e o **responsável da GERENCIA OP. LOGISTICA**, com a armazenagem da CEAGESP (01.01.01.01). TI/PROJETOS, DP e AUTOMAÇÃO entram quando o DP ligar os departamentos delas (em espera). Não precisa anotar a falta delas.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | No menu, abra **Estrutura** › **Organograma** | O quadro em cascata, com o texto "Cada pessoa fica abaixo do gestor do centro de custo dela (P-78)" e a legenda de cor por nível. No topo, uma caixa para cada gestor carregado, com nome, função e número (1, 2…) | ☐ Sim ☐ Não |
| 3.2 | Confira o aviso acima do quadro | "… colaboradores ativos ficam fora do quadro": são as pessoas de centros de custo ainda sem gestor. É esperado: o número cai à medida que o RH carrega os gestores | ☐ Sim ☐ Não |
| 3.3 | Clique no **+** da caixa do gestor das áreas do piloto | Abaixo dele, as pessoas de **CONTÁBIL/FISCAL**, com nome, função e número (1.1, 1.2…) | ☐ Sim ☐ Não |
| 3.4 | Clique no **+** da caixa do responsável da GERENCIA OP. LOGISTICA (se ela estiver no quadro) | Abaixo dele, a equipe da armazenagem da CEAGESP. Se a caixa não estiver no quadro, o gestor desse centro de custo ainda não foi carregado: anote o passo | ☐ Sim ☐ Não |
| 3.5 | Clique no nome de uma pessoa do quadro | Abre a ficha dessa pessoa (a Diretoria pode consultar o cadastro). Volte com o botão **Voltar** do navegador | ☐ Sim ☐ Não |
| 3.6 | Clique em **Expandir tudo** e depois em **Retrair tudo** | O quadro abre inteiro; depois, ficam só as caixas do topo | ☐ Sim ☐ Não |

## 4. Colaboradores e ficha (salário mascarado)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | No menu, abra **Pessoas** › **Colaboradores** | A lista de colaboradores, com o CPF com parte escondida e **sem** o botão **Editar** (a Diretoria só consulta) | ☐ Sim ☐ Não |
| 4.2 | Clique em **Visualizar** na linha de alguém que você conhece | A ficha: empresa, função, centro de custo e o CPF com parte escondida | ☐ Sim ☐ Não |
| 4.3 | Na ficha, procure o salário | O salário com o texto **"(mascarado na homologação)"** ao lado: é um valor de teste, não o real. Se aparecer **"—"**, o salário dessa pessoa ainda não foi carregado: anote o passo. Se aparecer um valor **sem** o texto, anote e avise o Bruno | ☐ Sim ☐ Não |

## 5. Primeira aprovação: registro de uma pendência do projeto

> Antes do teste, o Bruno (administrador) pediu a inclusão do item **"Centro de custo de TI/PROJETOS, DP e AUTOMAÇÃO"** na lista "Aguardando" (é o que falta para essas áreas entrarem no quadro). Quem pede não aprova: a decisão é sua. Aprovar só faz o aviso aparecer nas telas; nenhum dado de pessoa muda.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | No menu, abra **Aprovações** | A tela **Aprovações**, na aba **Para eu decidir**, com o número de pedidos ao lado de **Aprovações** no menu | ☐ Sim ☐ Não |
| 5.2 | Abra o pedido do cadastro **Aguardando** com o item **"Centro de custo de TI/PROJETOS, DP e AUTOMAÇÃO"** | O pedido, com quem pediu (o Bruno), a data, o que muda (**O que falta**, **De quem**, **De onde**, **Situação: Aguardando**, telas **Organograma** e **Colaboradores**) e os botões **Aprovar** e **Reprovar** | ☐ Sim ☐ Não |
| 5.3 | Confira os dados e clique em **Aprovar**; confirme em **Aprovar** | O pedido sai de **Para eu decidir**. Se algo não bater com o quadro acima, clique em **Reprovar**, escreva o motivo e avise o Bruno | ☐ Sim ☐ Não |
| 5.4 | Abra de novo **Estrutura** › **Organograma** | Agora aparece o aviso amarelo **"Aguardando: Centro de custo de TI/PROJETOS, DP e AUTOMAÇÃO"**, com de quem e de onde, acima do quadro | ☐ Sim ☐ Não |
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
| **Pedido pendente para ele** | O Bruno (ADMIN), pela tela, em **Pessoas** › **Cadastros do RH** › **Aguardando** › **Novo item**: **O que falta:** "Centro de custo de TI/PROJETOS, DP e AUTOMAÇÃO"; **De quem:** "DP"; **De onde:** "DE → PARA (departamentos sem par)"; **Situação:** Aguardando; **Telas:** Organograma e Colaboradores; **Enviar para aprovação**. Pedir às outras pessoas da DIRETORIA que **não** decidam esse pedido antes do teste. |
| **Carga do organograma** | Pelas telas, na ordem do relatório de 23/11 (feature/organograma-gestor-cc): DE → PARA dos 48 departamentos (DP pede, RH aprova); reenvio da folha (CEAGESP e ANHANGUERA) para preencher o centro de custo (RH envia, DP confere e aprova); vínculo do usuário do gestor das áreas do piloto com a ficha dele (ADMIN pede, Diretoria aprova); gestor dos centros de custo 01.02.14.29, 01.02.14.30 e 01.02.14.31 (ADMIN pede, RH aprova); usuário e gestor do 01.01.01.01 depois da planilha da Solange. |
| **Máscara do salário** | Ligada no 8443 desde 23/11 (checkpoint/1.2.6-mascara). Só o salário do cadastro é mascarado; o custo de pessoal continua real e cifrado. |
| **Depende de terceiros** | **Departamentos de TI/PROJETOS, DP e AUTOMAÇÃO** (entre os 19 sem par, com a Meire): sem eles, essas áreas ficam fora do quadro. **Responsável da GERENCIA OP. LOGISTICA** (planilha da Solange): sem ele, a armazenagem da CEAGESP fica fora do quadro. **Salário na ficha**: só aparece para quem já veio na carga da folha com salário. |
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
