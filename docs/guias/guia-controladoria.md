# Guia de uso — Controladoria

Custo de pessoal pelo eSocial: consulta da Ceagesp (empresa 00001) para a revisão do budget. Guia para seguir sozinho, a partir de 18/11/2026. Não há treinamento ao vivo.

Em cada passo: **O que fazer**, **O que deve aparecer** e **Deu certo?** (marque Sim ou Não).

## 0. Antes de começar

| | |
|---|---|
| **Endereço** | https://10.100.2.52:8443 — no Microsoft Edge ou no Google Chrome, num computador da empresa ligado à rede interna. Fora da rede da empresa o endereço não abre. |
| **Aviso do certificado** | Na primeira vez, o navegador mostra "Sua conexão não é particular". É esperado: o sistema de teste usa um certificado de teste. Clique em **Avançado** e depois em **Continuar para 10.100.2.52 (não seguro)**. |
| **Faixas no topo** | Em todas as telas aparecem duas faixas: "HOMOLOGAÇÃO — ambiente de teste" e, em vermelho, "Conexão com certificado de teste. Use só na rede interna.". É o ambiente de teste, não o definitivo. |
| **Seu acesso** | Você recebeu o e-mail "Seu acesso ao PeopleFlow" com o link para criar a sua senha. A senha é só sua: não anote neste guia nem mande por mensagem. Se não recebeu o e-mail, avise o Bruno pelo Teams. |
| **Regra de ouro** | Os valores são reais: verbas de cada pessoa. Use só para a revisão do budget da Controladoria (finalidade aprovada pelo encarregado da LGPD). **Você só consulta e baixa o Excel**: não importa, não classifica e não aprova nada. Toda abertura da tabela e todo Excel baixado ficam registrados com o seu login. |
| **Dúvidas** | Pelo Teams, para o Bruno, com o **número do passo** e um **print** da tela. Antes de mandar o print, cubra CPF e valores. |
| **Resultado** | Marque **Sim** ou **Não** em cada passo. Se for **Não**, anote o que apareceu no quadro do fim. |
| **Menu esperado** | Início, Aprovações, Departamento Pessoal (Custo de pessoal · eSocial) e Trocar senha |
| **Tempo previsto** | Cerca de 20 minutos |

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o endereço https://10.100.2.52:8443 (se aparecer o aviso do certificado, siga o quadro "Antes de começar") | A tela **Entrar no PeopleFlow**, com os campos **E-mail** e **Senha** | ☐ Sim ☐ Não |
| 1.2 | Digite o seu e-mail da empresa e a sua senha e clique em **Entrar** | A tela **Início** abre, com o menu à esquerda e o seu e-mail no alto à direita | ☐ Sim ☐ Não |
| 1.3 | Confira o menu à esquerda | Só aparecem as telas do seu papel (o guia diz quais) | ☐ Sim ☐ Não |

## 2. Abrir o custo de pessoal

> A competência só aparece depois que o DP confere e aprova (botão "Aprovar e liberar"). Antes disso, a tela avisa que "a Diretoria só vê competências aprovadas": o aviso vale para você também.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Departamento Pessoal** › **Custo de pessoal · eSocial** | O título **Custo de pessoal · eSocial** e o campo **Competência** | ☐ Sim ☐ Não |
| 2.2 | Em **Competência**, escolha **08/2026** (agosto) | O selo **Competência aprovada e liberada por … em …**. Se aparecer o aviso de que a competência ainda aguarda a aprovação do DP, pare aqui e avise o Bruno | ☐ Sim ☐ Não |

## 3. Custo da Ceagesp (empresa 00001)

> A Ceagesp é a **empresa 00001** da folha. A **conferência agregada** soma a 00001 com a 00002 (mesma raiz de CNPJ); por isso o custo só da Ceagesp sai da **Tabela por funcionário**, com o filtro **Empresa**.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | Clique na aba **Tabela por funcionário** | Uma linha por pessoa e, no fim, as linhas **Total** e **Média por pessoa** | ☐ Sim ☐ Não |
| 3.2 | No filtro **Empresa**, escolha **00001** | Só as pessoas da Ceagesp. A linha **Total** passa a ser o custo da Ceagesp; a coluna **Total eSocial** é o número para o budget | ☐ Sim ☐ Não |
| 3.3 | No filtro **Departamento**, escolha um departamento | Só as pessoas daquele departamento, com o **Total** do departamento. Volte para **Todos** para ver a Ceagesp inteira | ☐ Sim ☐ Não |
| 3.4 | Marque **Só fora do cadastro** e depois desmarque | Quem está no eSocial e não no cadastro do PeopleFlow (desligados no mês ou admitidos depois da carga). **Eles entram no Total**: o custo foi pago | ☐ Sim ☐ Não |
| 3.5 | Clique no título da coluna **Total eSocial** | A tabela é ordenada por esse valor; clicando de novo, inverte | ☐ Sim ☐ Não |
| 3.6 | Clique em **Limpar filtros** | A tabela volta a mostrar todas as empresas | ☐ Sim ☐ Não |
| 3.7 | Abra o filtro **Centro de custo** | Por enquanto vem vazio: o centro de custo dos colaboradores depende do DE → PARA do DP. Use **Departamento** | ☐ Sim ☐ Não |

## 4. Baixar o Excel

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Aplique os filtros que quiser (ex.: **Empresa** = **00001**) | A tabela mostra só o que foi filtrado | ☐ Sim ☐ Não |
| 4.2 | Clique em **Baixar Excel** | Baixa a planilha **com os mesmos filtros**, e o rodapé **Aprovado por …**. O arquivo tem dado real de cada pessoa: guarde só na pasta da Controladoria na rede da empresa; não mande por Teams, WhatsApp nem e-mail externo | ☐ Sim ☐ Não |
| 4.3 | Abra a planilha e confira o **Total eSocial** com a linha **Total** da tela | Os dois batem | ☐ Sim ☐ Não |

## 5. O que o Total eSocial inclui e não inclui

| | |
|---|---|
| **Inclui** | **Total proventos** do mês (salário base, horas extras, adicional noturno, insalubridade, periculosidade, DSR, outros proventos e **verbas rescisórias**) **+ FGTS** do mês. Fonte: eventos do eSocial S-1200, S-2299 e retornos S-5001, S-5003 e S-5011 |
| **Não inclui** | **INSS patronal** (parte da empresa, RAT e terceiros), **benefícios** (VR, VA, convênio médico e outros) e **provisões** (férias e 13º). Entram numa próxima etapa, por uma segunda importação; até lá, some por fora no budget |
| **Aparece, mas não soma** | **Descontos** e **INSS (segurado)**: são do empregado, saem do salário. Não entram no **Total eSocial** |
| **Competência** | O mês de referência da folha no eSocial (ex.: 08/2026). A rescisão entra na competência do desligamento, mesmo que seja paga no mês seguinte (decisão do DP, 16/11) |
| **Meses seguintes** | Setembro e outubro aparecem no campo **Competência** quando o DP importar e aprovar cada mês |

## 6. Histórico

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | Clique na aba **Histórico** | A importação, a aprovação do DP e as suas consultas e exportações, com data, hora e login | ☐ Sim ☐ Não |

## 7. Sair

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 7.1 | Clique em **Sair**, no alto à direita | Volta para a tela **Entrar no PeopleFlow** | ☐ Sim ☐ Não |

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
