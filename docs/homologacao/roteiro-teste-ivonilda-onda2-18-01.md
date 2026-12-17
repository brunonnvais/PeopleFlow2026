# Roteiro de teste do PeopleFlow — Ivonilda (Recursos Humanos) — Onda 2 (férias e ponto) — 18/01/2027 — dados fictícios

*Versão de 17/12/2026 para revisão do Bruno.*

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 9).

Os passos marcados **"não testar ainda"** dependem de uma resposta ou de uma parte que ainda não foi construída: leia, mas
não precisa fazer. Não precisa fazer tudo de uma vez. Pode parar e continuar depois do ponto em que parou.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | `https://peopleflow-teste.serbom.com.br` (instância dos **pilotos**, só com **dados fictícios**, separada do 8443). O **Bruno** confirma na véspera — **não depende de nós, aguardando o Henrique** publicar o endereço (o mesmo do teste da Meire, 15/01) |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Seu acesso** | O **Bruno** encaminha, pelo e-mail da empresa, **só o link de acesso**. A **senha provisória ele entrega pessoalmente**. Senha nunca vai por e-mail nem por chat |
| **Dados do teste** | **Todos os dados são inventados**: pessoas ("Pessoa Fictícia 001"…), matrículas (F-0001…), empresas (FIC-01 e FIC-02) e centros de custo. Os saldos de férias foram carregados e aprovados no teste da Meire |
| **Arquivos do teste** | Na pasta **teste-onda2-ivonilda**, que o Bruno entrega: **07-anexo-exemplo-ficticio.pdf** (um PDF de exemplo, sem nome nem dado de ninguém), **08-anexo-grande-ficticio.pdf** (mais de 10 MB) e **09-documento-ficticio.docx**. **Nunca use um atestado de verdade** neste teste |
| **Quem mais participa** | **Você pede e cadastra.** Quem decide: **outra pessoa do RH** (cadastros do RH, parâmetros e a primeira etapa das ausências) e o **DP** (a última etapa). Nos dois casos, o Bruno, com usuários de teste. Quem pede nunca aprova o próprio pedido |
| **Tempo previsto** | Cerca de 1h30 |

**Aviso que aparece nas telas:** "Algumas regras … ainda estão em definição com o RH e o DP." É esperado.

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link que o Bruno encaminhou e entre com o seu e-mail e a senha provisória que ele entregou pessoalmente | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (de 12 a 200 caracteres, com letra maiúscula, letra minúscula, número e caractere especial) | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |

## 2. Cadastros do RH — tipos de ausência

Cada tipo diz: **Exige anexo**, **Usa o saldo de férias**, **Contagem dos dias** (corridos ou úteis) e **Primeira aprovação**
(Gestor do centro de custo ou RH; depois, sempre o DP). O formulário **não traz nenhuma escolha pronta**.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Pessoas** › **Cadastros do RH** › **Tipos de ausência** | Os 3 tipos que o Bruno cadastrou para o teste: **Férias**, **Afastamento médico** e **Folga abonada**, com os quatro campos | ☐ Sim ☐ Não |
| 2.2 | Confira os valores: Férias (usa o saldo, dias corridos, primeira aprovação RH); Afastamento médico (exige anexo, corridos, RH); Folga abonada (dias úteis, Gestor do centro de custo) | Estão como o RH usaria? Se não, anote na seção 9 (os valores são proposta) | ☐ Sim ☐ Não |
| 2.3 | Crie um tipo novo: **"Licença casamento (teste)"** — Exige anexo: **Sim**; Usa o saldo: **Não**; Contagem: **Dias corridos**; Primeira aprovação: **RH**. Envie | Mensagem de que foi para aprovação. O tipo só aparece ativo depois de aprovado | ☐ Sim ☐ Não |
| 2.4 | Tente enviar outro tipo **sem escolher** a contagem | O sistema não aceita e aponta o campo: "Escolha como contar os dias: corridos ou úteis." | ☐ Sim ☐ Não |
| 2.5 | Avise o Bruno: **outra pessoa do RH** aprova o pedido do 2.3 | O tipo novo aparece na lista | ☐ Sim ☐ Não |

## 3. Cadastros do RH — motivos de justificativa do ponto e feriados

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | Abra **Cadastros do RH** › **Motivos de justificativa do ponto** | A lista **vazia** e a nota de que a lista ainda está em definição | ☐ Sim ☐ Não |
| 3.2 | Crie dois motivos de teste: **"Esquecimento da marcação"** e **"Problema no equipamento"**. Envie cada um | Mensagem de que foi para aprovação | ☐ Sim ☐ Não |
| 3.3 | Avise o Bruno: outra pessoa do RH **aprova** os dois | Os dois aparecem na lista | ☐ Sim ☐ Não |
| 3.4 | Abra **Cadastros do RH** › **Feriados** e crie **"Feriado de teste Onda 2"** numa data que o Bruno indicar, tipo de feriado que já existe, abrangência **empresa** FIC-01 | Mensagem de que foi para aprovação | ☐ Sim ☐ Não |
| 3.5 | Avise o Bruno: outra pessoa do RH aprova | O feriado aparece na lista, com o dia da semana | ☐ Sim ☐ Não |

*Em definição:* a lista definitiva dos motivos e quem justifica e quem valida a justificativa (decisão do Bruno; a
especificação diz "gestor justifica, RH valida").

## 4. Pedir ausência com anexo

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Abra **Pessoas** › **Férias e ausências** e clique em **Novo pedido** | O formulário em blocos: **Quem e o quê**, **Período** e **Anexo**; embaixo, **Voltar**, **Conferir os dias** e **Enviar para aprovação** | ☐ Sim ☐ Não |
| 4.2 | Escolha a **Pessoa Fictícia 003**, tipo **Afastamento médico**, um período de 3 dias que inclua o feriado do passo 3.4. Clique em **Conferir os dias** | "Dias contados: 3." e o aviso de feriado no período. Sem o anexo escolhido: "Este tipo de ausência exige anexo." | ☐ Sim ☐ Não |
| 4.3 | Em **Anexo**, escolha **09-documento-ficticio.docx** | O sistema recusa: "O anexo precisa ser PDF, JPG ou PNG." | ☐ Sim ☐ Não |
| 4.4 | Escolha **08-anexo-grande-ficticio.pdf** | O sistema recusa: "O anexo passa de 10 MB." | ☐ Sim ☐ Não |
| 4.5 | Escolha **07-anexo-exemplo-ficticio.pdf** e clique em **Enviar para aprovação** | "Enviado para aprovação na Central. A ausência só vale depois de aprovada pelo DP." A dica diz que **o nome do arquivo não é guardado** | ☐ Sim ☐ Não |
| 4.6 | Abra **Aprovações** › **Minhas solicitações** | O pedido, esperando a etapa do **RH** (primeira aprovação do tipo) | ☐ Sim ☐ Não |
| 4.7 | Abra **Aprovações** › **Para eu decidir** | O seu pedido **não** aparece para você decidir (quem pede não aprova) | ☐ Sim ☐ Não |
| 4.8 | Avise o Bruno: outra pessoa do RH aprova e, depois, o DP aprova | Em **Pedidos e ausências**, a ausência aprovada; na aba **Calendário**, os 3 dias | ☐ Sim ☐ Não |
| 4.9 | Peça outra ausência para a **mesma pessoa**, com um dia **dentro** do afastamento | "Há o que corrigir antes de enviar." — sobreposição com outra ausência | ☐ Sim ☐ Não |

## 5. Ver saldos e pedir férias

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | Abra **Férias e ausências** › aba **Saldos de férias** | Os saldos carregados no teste da Meire. Acima, "sem limite definido" | ☐ Sim ☐ Não |
| 5.2 | Peça **Férias** de 10 dias para a **Pessoa Fictícia 004** (tem saldo). Clique em **Conferir os dias** | "Dias contados: 10." e "Saldo de férias disponível: … dias." | ☐ Sim ☐ Não |
| 5.3 | Envie o pedido e volte a **Saldos de férias** | O saldo disponível da 004 já desconta os 10 dias (pedido na fila fica **reservado**) | ☐ Sim ☐ Não |
| 5.4 | Peça **Férias** para uma pessoa **sem saldo carregado** (o Bruno indica) | O sistema recusa: "Não há saldo de férias carregado para este colaborador." | ☐ Sim ☐ Não |
| 5.5 | Avise o Bruno: o pedido do 5.2 é **reprovado** (motivo "teste do fluxo") | O saldo da 004 volta ao valor de antes | ☐ Sim ☐ Não |

*Em definição:* o limite de dias acumulados para o alerta (proposta: 30 dias); o leiaute da planilha de saldos segue o relatório
de férias do Alterdata, que ainda não chegou.

## 6. Dispensa de registro de ponto (pedir)

**Ninguém real é marcado** até a resposta da Maria Clara. Aqui, só colaborador fictício.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | Abra **Colaboradores**, procure a **Pessoa Fictícia 011** e clique em **Visualizar** | **Dispensado de registro de ponto: Não** e o botão **Dispensar de registro de ponto** | ☐ Sim ☐ Não |
| 6.2 | Clique em **Dispensar de registro de ponto** | A janela pergunta "Dispensar de registro de ponto: Pessoa Fictícia 011 (matrícula F-0011)?", explica que o dispensado não gera falta nem "sem marcação" e que **o DP aprova** | ☐ Sim ☐ Não |
| 6.3 | Clique em **Enviar** | "Pedido enviado para aprovação. O cadastro só muda depois de aprovado." A ficha avisa que há alteração esperando aprovação e o botão some | ☐ Sim ☐ Não |
| 6.4 | Clique em **Editar** na mesma ficha (se aparecer) | A dispensa **não** está no formulário de edição comum | ☐ Sim ☐ Não |
| 6.5 | Avise o Bruno: o **DP** aprova | A ficha mostra **Sim** e o botão passa a **Tirar a dispensa de registro de ponto** | ☐ Sim ☐ Não |
| 6.6 | Clique em **Tirar a dispensa de registro de ponto** e em **Enviar**. Avise o Bruno: o DP **reprova** | A ficha continua **Sim** | ☐ Sim ☐ Não |

## 7. Faltas, atrasos e jornada (ver) e parâmetros do ponto

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 7.1 | No menu, abra **Configurações** › **Parâmetros** | **Ponto — tolerância de atraso por marcação (minutos)** = 5 e **Ponto — tolerância de atraso por dia (minutos)** = 10. **Férias — limite de dias acumulados (alerta)** e os três **Benefícios — dias que dão direito a …** aparecem "Sem valor (aguardando a definição)" | ☐ Sim ☐ Não |
| 7.2 | Troque a tolerância **por marcação** de 5 para 6 e clique em **Enviar para aprovação** | "Enviado para aprovação (RH). O valor só muda depois de aprovado." O valor em vigor continua 5 | ☐ Sim ☐ Não |
| 7.3 | Avise o Bruno: outra pessoa do RH **reprova** (os 5 e 10 minutos vêm da CLT, art. 58, § 1º) | O valor continua **5** | ☐ Sim ☐ Não |
| 7.4 | **Não altere** os parâmetros sem valor | Dependem de decisão (limite de férias) e da regra D5 da Meire (benefícios) | — |
| 7.5 | Abra **Ponto e ocorrências** › aba **Ocorrências**, informe o período do arquivo de ponto do teste da Meire (o Bruno diz as datas) e clique em **Ver o período** | As **faltas**, **atrasos** e **marcações ímpares** de todos os colaboradores fictícios. A falta só aparece no dia seguinte | ☐ Sim ☐ Não |
| 7.6 | Numa **Falta**, clique em **Ver o dia** | A linha do tempo do dia com o **horário contratual** (a jornada vem do arquivo de ponto) e "AEJ: falta" | ☐ Sim ☐ Não |
| 7.7 | Abra a linha do tempo da **Pessoa Fictícia 001** no período das férias aprovadas em 15/01 | "Ausência: Férias" nos dias das férias e **nenhuma falta** | ☐ Sim ☐ Não |
| 7.8 | **Não testar ainda:** justificar uma falta ou um atraso | Quem justifica e quem valida ainda depende de decisão; a lista de motivos é a da seção 3 | — |

## 8. Trilha LGPD do anexo do atestado

Abrir o anexo exige a permissão **"Ver CID e anexo do atestado"** (hoje só RH e DP, **a confirmar com o Tadeu**). Toda
abertura fica registrada, sem o conteúdo.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 8.1 | Na Central, abra o pedido do passo 4.5 | O anexo aparece **só como tipo e tamanho** (o conteúdo nunca aparece no pedido) | ☐ Sim ☐ Não |
| 8.2 | **Não testar ainda:** abrir o anexo e conferir em **Segurança** › **LGPD** › **Acessos a dados restritos** | **A tela ainda não tem o botão para abrir o anexo** (só existe no servidor). Fica para o reteste, se o botão for feito até lá | — |

## 9. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 20/01**. Os dados são fictícios, mas mande prints só pelo e-mail da
empresa.

| Passo (ex.: 4.2) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.

---

*Para a equipe (não vai para a Ivonilda): ambiente fictício do teste da Meire, cópia de segurança antes e depois. Antes do
teste: permissões pela tela **Grupos**, com aprovação — RH: Tipos de ausência (ver, editar), Motivos de justificativa do ponto
(ver, editar), Férias e ausências (ver, criar), Saldos de férias (ver, criar); saldos da Meire aprovados em 15/01, com a 004
com saldo e uma pessoa sem saldo; data do "Feriado de teste Onda 2" num dia útil dentro do período do passo 4.2; kit
dos pilotos, arquivos 07 (PDF de exemplo sem dado pessoal), 08 (PDF de mais de 10 MB) e 09 (.docx), gerados por
`scripts/gerar-kit-pilotos-onda2.js` (NSI-237). Quem decide: "outra pessoa do RH" =
o Bruno pelo rh2.ficticio; DP = o Bruno pelo dp.ficticio. Passo 4.2: conferir antes se a prévia ("Conferir os dias") já aponta a
falta do anexo ou se só o envio aponta. Se o botão de abrir o anexo for feito até o reteste, o 8.2 entra no roteiro de
26/01.*
