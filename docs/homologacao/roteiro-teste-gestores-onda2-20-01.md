# Roteiro de teste do PeopleFlow — Gestores — Onda 2 (férias e ponto) — 20/01/2027 — dados fictícios

*Versão de 17/12/2026 para revisão do Bruno.*

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 8).

O ponto principal deste teste é **o que cada gestor vê**: só a própria equipe. Se aparecer alguém de fora da sua equipe,
anote. Os passos marcados **"não testar ainda"** dependem de uma resposta ou de uma parte que ainda não foi construída.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | `https://peopleflow-teste.serbom.com.br` (instância dos **pilotos**, só com **dados fictícios**, separada do 8443). O **Bruno** confirma na véspera — **não depende de nós, aguardando o Henrique** publicar o endereço (o mesmo dos testes de 15 e 18/01) |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste" |
| **Seu acesso** | O **Bruno** encaminha, pelo e-mail da empresa, **só o link de acesso**. A **senha provisória ele entrega pessoalmente** |
| **Dados do teste** | **Todos os dados são inventados.** Neste ambiente, cada gestor é ligado a um **centro de custo fictício**: **Gestor A** = centro de custo **01.01.01.03** (equipe A); **Gestor B** = **01.01.01.05** (equipe B). As pessoas são "Pessoa Fictícia 001"… |
| **Quem participa** | **Gestor A** e **Gestor B** (gestores do piloto, a definir pela Ivonilda), lado a lado, cada um no seu computador. O **Bruno** faz o papel do **RH** e do **DP** com usuários de teste. Só o **Gestor A** está no grupo **"Visualiza salário"** |
| **Cuidado** | Não mande prints por chat ou WhatsApp, mesmo com dados fictícios: só pelo e-mail da empresa, para o Bruno |
| **Tempo previsto** | Cerca de 1h |

## 1. Entrar no sistema (cada gestor)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link que o Bruno encaminhou e entre com o seu e-mail e a senha provisória | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (de 12 a 200 caracteres, com letra maiúscula, letra minúscula, número e caractere especial) | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |
| 1.3 | Abra o grupo **Pessoas** | **Férias e ausências** e **Ponto e ocorrências**. **Não** aparecem **Usuários**, **Grupos de usuários**, **Parâmetros** nem **Importar arquivo** (aba do ponto) | ☐ Sim ☐ Não |

## 2. Ausências da própria equipe

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | Gestor A: abra **Férias e ausências** › aba **Pedidos e ausências** | Só pessoas do centro de custo **01.01.01.03**. Entre elas, as férias e o afastamento médico aprovados nos testes de 15 e 18/01 (se forem da equipe A) | ☐ Sim ☐ Não |
| 2.2 | Gestor B: abra a mesma tela | Só pessoas do **01.01.01.05**. **Nenhuma** pessoa da equipe A | ☐ Sim ☐ Não |
| 2.3 | Gestor A: procure na busca o nome de uma pessoa da **equipe B** (o Bruno indica) | Nada aparece | ☐ Sim ☐ Não |
| 2.4 | Gestor A: abra a aba **Calendário** e vá ao mês das ausências do teste (**‹ Mês anterior** / **Próximo mês ›**) | A grade só com a equipe A: **Ausência aprovada**, **Pedido na fila**, **Dia emendado**, **Feriado** | ☐ Sim ☐ Não |
| 2.5 | *(Opcional)* Gestor A: abra o calendário no celular, na rede da empresa | A agenda em cartões, só com a equipe A | ☐ Sim ☐ Não |
| 2.6 | **Não testar ainda:** saldos de férias da equipe | Quem vê os saldos ainda depende de decisão (proposta: o gestor, os da equipe) | — |

## 3. Ponto da própria equipe

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | Gestor A: abra **Ponto e ocorrências** › aba **Ocorrências**, informe o período que o Bruno indicar e clique em **Ver o período** | Só ocorrências (**Falta**, **Atraso**, **Marcações ímpares**) de pessoas da equipe A | ☐ Sim ☐ Não |
| 3.2 | Gestor A: abra a aba **Linha do tempo** e abra a lista **Colaborador** | Só pessoas da equipe A | ☐ Sim ☐ Não |
| 3.3 | Gestor B: faça o mesmo | Só a equipe B | ☐ Sim ☐ Não |
| 3.4 | Gestor A: abra a linha do tempo de uma pessoa da equipe com **afastamento médico** aprovado | O dia mostra "Ausência: Afastamento médico" (o **tipo** aparece; o anexo não) | ☐ Sim ☐ Não |
| 3.5 | **Não testar ainda:** justificar uma ocorrência | Quem justifica e quem valida ainda depende de decisão (a especificação diz "gestor justifica, RH valida") | — |
| 3.6 | **Não testar ainda:** painel do gestor (contagem do dia da equipe) | Fica para depois (decisão do Bruno de 16/12): nesta onda o acompanhamento é pelas telas de ocorrências, linha do tempo e calendário | — |

## 4. Pedir folga abonada para a equipe

O tipo **Folga abonada** tem a primeira aprovação do **gestor do centro de custo**. Quando **o próprio gestor pede**, a
primeira etapa vai para o **RH** (para que ninguém aprove o próprio pedido); depois, sempre o DP.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Gestor A: em **Férias e ausências**, clique em **Novo pedido** | O formulário: **Quem e o quê**, **Período**, **Anexo** | ☐ Sim ☐ Não |
| 4.2 | Abra a lista **Colaborador** | Só pessoas da equipe A | ☐ Sim ☐ Não |
| 4.3 | Escolha uma pessoa da equipe, tipo **Folga abonada**, **1 dia útil** (o Bruno indica a data). Clique em **Conferir os dias** | "Dias contados: 1." e "Pode enviar." | ☐ Sim ☐ Não |
| 4.4 | Clique em **Enviar para aprovação** | "Enviado para aprovação na Central. A ausência só vale depois de aprovada pelo DP." | ☐ Sim ☐ Não |
| 4.5 | Abra **Aprovações** › **Minhas solicitações** | O pedido, esperando o **RH** (porque foi você quem pediu) | ☐ Sim ☐ Não |
| 4.6 | Avise o Bruno: o RH e o DP aprovam | O dia aparece no **Calendário** como ausência aprovada | ☐ Sim ☐ Não |

## 5. Aprovar a etapa do gestor

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | Avise o Bruno: com o usuário de teste do RH, ele pede uma **Folga abonada** para uma pessoa da **equipe A** | — | ☐ Sim ☐ Não |
| 5.2 | Gestor A: abra **Aprovações** › **Para eu decidir** | O pedido, com colaborador, centro de custo, tipo, período e dias contados | ☐ Sim ☐ Não |
| 5.3 | Gestor B: abra **Aprovações** › **Para eu decidir** | O pedido **não** aparece (não é da equipe B) | ☐ Sim ☐ Não |
| 5.4 | Gestor A: clique em **Aprovar** | O pedido sai da sua lista e segue para o **DP** | ☐ Sim ☐ Não |
| 5.5 | Avise o Bruno: o DP aprova. Gestor A: abra o **Calendário** | A folga aparece como ausência aprovada | ☐ Sim ☐ Não |

## 6. Atestado: o gestor não abre

O **CID e o anexo do atestado** ficam só com RH e DP (**a confirmar com o Tadeu**). O gestor vê que a pessoa está afastada e o
tipo da ausência, mas não o documento.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | Gestor A: procure, em **Pedidos e ausências** e no **Calendário**, o afastamento médico da equipe | Aparecem o tipo e o período. **Não há** botão nem link para abrir o anexo | ☐ Sim ☐ Não |
| 6.2 | Se aparecer qualquer forma de abrir o atestado | **Pare e anote** na seção 8 (é erro) | ☐ Sim ☐ Não |

## 7. Salário só no grupo "Visualiza salário"

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 7.1 | Gestor A (no grupo "Visualiza salário"): abra **Colaboradores**, uma pessoa da equipe A, **Visualizar** | A linha **Salário** aparece | ☐ Sim ☐ Não |
| 7.2 | Gestor B (fora do grupo): abra uma pessoa da equipe B | **Não** aparece a linha **Salário** | ☐ Sim ☐ Não |
| 7.3 | Gestor A: tente abrir uma pessoa da **equipe B** pelo endereço que o Bruno mostrar | Acesso negado (a pessoa não é da equipe) | ☐ Sim ☐ Não |
| 7.4 | **Não testar ainda:** "Visualiza salário" vê **só a equipe ou todos?** | Depende da confirmação do Tadeu. Hoje: só a equipe | — |

## 8. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 21/01, às 12h** (a correção e o reteste são até 26/01).

| Passo (ex.: 5.3) | Quem (Gestor A ou B) | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.

---

*Para a equipe (não vai para os gestores): cópia de segurança antes e depois. Antes do teste: (1) usuários dos dois gestores
criados pela tela, com aprovação, no grupo **GESTOR**, cada um ligado como gestor do seu centro de custo fictício (Gestores de
centro de custo, com aprovação); só o Gestor A no grupo **Visualiza salário**; (2) permissão "Férias e ausências da minha
equipe × criar" ao GESTOR pela tela **Grupos** (as sementes só dão o **ver**); (3) tipo **Folga abonada** com primeira
aprovação "Gestor do centro de custo"; (4) ao menos um afastamento médico aprovado (com anexo) na equipe A — conferir que os
dos dias 15 e 18/01 caíram na equipe A ou criar um com `scripts/carga-pilotos-onda2.js --etapa pedidos-gestores --pessoa
"Pessoa Fictícia NNN"` (prévia; depois `--enviar`; RH e DP aprovam pela tela); (5) a pessoa e o endereço do passo 7.3. No 4.5, conferir antes que o
pedido do próprio gestor cai no RH (ON2-8) e ajustar o texto se não cair. Quem decide: RH = rh.ficticio (que não pediu),
DP = dp.ficticio. Os nomes reais dos gestores não entram no roteiro.*
