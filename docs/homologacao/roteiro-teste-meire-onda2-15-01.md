# Roteiro de teste do PeopleFlow — Meire (Departamento Pessoal) — Onda 2 (férias e ponto) — 15/01/2027 — dados fictícios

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
| **Endereço do sistema** | `https://peopleflow-teste.serbom.com.br` (instância dos **pilotos**, só com **dados fictícios**, separada do 8443). O **Bruno** confirma na véspera — **não depende de nós, aguardando o Henrique** publicar o endereço |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Seu acesso** | O **Bruno** encaminha, pelo e-mail da empresa, **só o link de acesso**. A **senha provisória ele entrega pessoalmente**. Senha nunca vai por e-mail nem por chat |
| **Dados do teste** | **Todos os dados são inventados**: pessoas ("Pessoa Fictícia 001", "Pessoa Fictícia 002"…), matrículas (F-0001…), empresas (FIC-01 e FIC-02), centros de custo e o arquivo de ponto. Nada bate com o Alterdata: é esperado |
| **Arquivos do teste** | Na pasta **teste-onda2-meire**, que o Bruno entrega: a planilha **04-saldos-ferias-ficticios.csv** e o arquivo de ponto **05-aej-ficticio.txt**. Nenhum arquivo real de ponto ou de férias entra neste teste |
| **Quem mais participa** | O **Bruno**, com usuários de teste do RH, envia a planilha de saldos, o arquivo de ponto e os pedidos; **você aprova ou reprova** o que é do DP. Quem pede nunca aprova o próprio pedido |
| **Tempo previsto** | Cerca de 1h30 |

**Aviso que aparece nas telas:** "Algumas regras … ainda estão em definição com o RH e o DP." É esperado: as regras em aberto
estão listadas no fim de cada seção.

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link que o Bruno encaminhou e entre com o seu e-mail e a senha provisória que ele entregou pessoalmente | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (de 12 a 200 caracteres, com letra maiúscula, letra minúscula, número e caractere especial) | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |
| 1.3 | Abra o grupo **Pessoas** no menu | Aparecem **Férias e ausências** e **Ponto e ocorrências**. No grupo **Departamento Pessoal** aparece **VA, refeição e VT × presença** | ☐ Sim ☐ Não |

## 2. Saldos de férias (carga da planilha fictícia)

A planilha tem as colunas **CPF, Empresa, Saldo (dias) e Data de referência**. Quem envia a carga é o RH (o Bruno, com
usuário de teste); **o DP aprova** na Central. O saldo só muda depois da aprovação.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | Abra **Férias e ausências** › aba **Saldos de férias** | A lista dos colaboradores fictícios **sem saldo**. Acima, o aviso do limite: "sem limite definido" (o limite de dias acumulados ainda não tem valor) | ☐ Sim ☐ Não |
| 2.2 | Avise o Bruno: ele envia a planilha **04-saldos-ferias-ficticios.csv** | Para ele: "Planilha de saldos enviada para aprovação do DP. Os saldos só mudam depois de aprovados." | ☐ Sim ☐ Não |
| 2.3 | Abra **Aprovações** › **Para eu decidir** e abra o pedido da carga | O arquivo, quantos **saldos novos**, **alterados** e **linhas iguais (nada muda)**, e cada colaborador com o saldo de antes → o novo | ☐ Sim ☐ Não |
| 2.4 | Confira 3 linhas com a planilha impressa que o Bruno entregou e clique em **Aprovar** | O pedido sai da lista | ☐ Sim ☐ Não |
| 2.5 | Volte a **Saldos de férias** | Os colaboradores da planilha com o saldo carregado | ☐ Sim ☐ Não |
| 2.6 | Avise o Bruno: ele envia **a mesma planilha** de novo | Na prévia dele, todas as linhas aparecem como **iguais (nada muda)** e não há o que enviar | ☐ Sim ☐ Não |
| 2.7 | Avise o Bruno: agora que há saldo, ele envia os pedidos de **Férias** da Pessoa Fictícia 001 e de **Folga abonada** da Pessoa Fictícia 002, e outra pessoa aprova a **primeira etapa** (RH ou gestor) | Para ele: "enviado para aprovação". Em seguida os dois pedidos chegam para você (seção 3) | ☐ Sim ☐ Não |
| 2.8 | **Não testar ainda:** carregar os saldos a partir do **relatório de férias do Alterdata** | Depende do relatório que pedimos a você em 10/12. Hoje a carga é só pela planilha fictícia deste teste | — |

*Em definição:* o leiaute da planilha se ajusta ao relatório de férias do Alterdata quando ele chegar (pedido a você em 10/12);
saldo em dias inteiros, um saldo por colaborador e empresa (decisão do Bruno pendente).

## 3. Aprovar ausências na Central

Os pedidos do passo 2.7 chegam **já aprovados na primeira etapa** (gestor ou RH). A última etapa é sempre do DP.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | Abra **Férias e ausências** › aba **Pedidos e ausências** | Os pedidos na fila e as ausências aprovadas, com busca, filtros e ordem. **Abrir pedido** leva à Central | ☐ Sim ☐ Não |
| 3.2 | Abra **Aprovações** › **Para eu decidir** e abra o pedido de **Férias** da **Pessoa Fictícia 001** | Colaborador, centro de custo, tipo, período, **dias contados**, feriados e dias emendados no período, **saldo de férias** e o anexo (se houver) **só como tipo e tamanho** | ☐ Sim ☐ Não |
| 3.3 | Clique em **Aprovar** | O pedido sai da lista. Em **Pedidos e ausências**, aparece como ausência aprovada | ☐ Sim ☐ Não |
| 3.4 | Abra **Saldos de férias** e procure a Pessoa Fictícia 001 | O saldo **diminuiu** os dias das férias aprovadas | ☐ Sim ☐ Não |
| 3.5 | Abra o pedido de **Folga abonada** da **Pessoa Fictícia 002**, clique em **Reprovar** e escreva o motivo ("teste do fluxo") | O pedido fica reprovado; a folga não entra nas ausências | ☐ Sim ☐ Não |
| 3.6 | Abra a aba **Calendário** e vá ao mês das férias aprovadas (botões **‹ Mês anterior** e **Próximo mês ›**) | A grade pessoa × dia com **Ausência aprovada**, **Pedido na fila**, **Dia emendado** e **Feriado**. A folga reprovada não aparece | ☐ Sim ☐ Não |
| 3.7 | *(Opcional)* Abra o calendário no celular | A grade vira uma agenda em cartões | ☐ Sim ☐ Não |

*Em definição:* afastamento médico durante as férias (hoje duas ausências que se cruzam sempre bloqueiam); quem pede ausência
(hoje o RH, por todos, e o gestor, pela equipe; o DP aprova).

## 4. Importar o arquivo de ponto (AEJ fictício) e aprovar

Só arquivo **fictício**: arquivo real de ponto só depois do registro LGPD do ponto. Quem envia é o Bruno (usuário de teste
do RH); **você aprova**. *Em definição (decisão do Bruno):* passar a importação para o DP, com outra pessoa do DP aprovando.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Avise o Bruno: ele abre **Ponto e ocorrências** › aba **Importar arquivo**, escolhe **05-aej-ficticio.txt** e clica em **Ver a prévia** | Na tela dele: "Arquivo AEJ da empresa FIC-01", marcações no arquivo, novas, já importadas, ligadas a um colaborador, sem colaborador na empresa, dias com horário contratual, faltas apontadas, vínculos sem marcação no período (**não é falta**). **Nenhum CPF inteiro** | ☐ Sim ☐ Não |
| 4.2 | O Bruno clica em **Enviar para aprovação** | Para ele: "Arquivo enviado para aprovação do DP. As marcações só entram depois de aprovadas." | ☐ Sim ☐ Não |
| 4.3 | Abra **Aprovações** › **Para eu decidir** e abra o pedido do arquivo de ponto | Só **totais** (arquivo, empresa, marcações, novas, ligadas, sem colaborador, dias com horário, faltas apontadas). Nunca CPF nem horário | ☐ Sim ☐ Não |
| 4.4 | Clique em **Aprovar** | O pedido sai da lista | ☐ Sim ☐ Não |
| 4.5 | Peça ao Bruno para enviar **o mesmo arquivo** de novo | A prévia diz "Este mesmo arquivo já foi importado antes." e **Novas: 0**: não há o que enviar (nada duplica) | ☐ Sim ☐ Não |
| 4.6 | Peça ao Bruno para enviar o arquivo **06-aej-com-erro.txt** | "O arquivo tem erros: nada é enviado.", com a linha e o motivo, **sem mostrar o conteúdo** | ☐ Sim ☐ Não |

## 5. Linha do tempo e ocorrências do ponto

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | Abra **Ponto e ocorrências** › aba **Ocorrências**. Em **De** e **Até**, informe o período do arquivo (o Bruno diz as datas) e clique em **Ver o período** | As ocorrências do período: **Falta**, **Atraso** e **Marcações ímpares**, com o colaborador e o dia. A frase "falta só aparece no dia seguinte" | ☐ Sim ☐ Não |
| 5.2 | Numa ocorrência de **Falta**, clique em **Ver o dia** | A **Linha do tempo** do colaborador naquele dia: marcações, horário contratual (do AEJ), "AEJ: falta", e se o dia tem arquivo importado | ☐ Sim ☐ Não |
| 5.3 | Na aba **Linha do tempo**, escolha a **Pessoa Fictícia 001** e um período que inclua as férias aprovadas no passo 3.3 | Nos dias das férias: "Ausência: Férias" e **nenhuma falta**, mesmo sem marcação | ☐ Sim ☐ Não |
| 5.4 | Na mesma linha do tempo, procure um feriado do período | "Feriado: …" no dia, sem falta | ☐ Sim ☐ Não |
| 5.5 | Escolha um colaborador que está no arquivo **sem nenhuma marcação** (o Bruno indica a matrícula) | "Sem marcações", **sem falta** (vínculo sem marcação não é falta; a falta vem só do AEJ) | ☐ Sim ☐ Não |
| 5.6 | **Atraso:** confira uma ocorrência de atraso (o Bruno indica) | Atraso só quando uma entrada passa de **5 minutos** ou a soma do dia passa de **10 minutos** (valores em **Configurações › Parâmetros**) | ☐ Sim ☐ Não |
| 5.7 | **Não testar ainda:** justificar uma ocorrência | Depende da decisão sobre **quem justifica e quem valida** (a especificação diz "gestor justifica, RH valida"; hoje o sistema manda ao DP) e da lista de motivos. Nenhum grupo tem a permissão de justificar | — |

## 6. Dispensa de registro de ponto (aprovar)

Quem pede é o RH ou o DP; **o DP aprova**; quem pediu não aprova. **Ninguém real foi marcado**: a lista de quem é dispensado
depende da resposta da Maria Clara. Aqui só com colaborador fictício.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | Avise o Bruno: com usuário de teste do RH, ele abre a **Pessoa Fictícia 010**, clica em **Dispensar de registro de ponto** e em **Enviar** | Para ele: "Pedido enviado para aprovação. O cadastro só muda depois de aprovado." | ☐ Sim ☐ Não |
| 6.2 | Abra **Aprovações** › **Para eu decidir** e abra o pedido | O que muda: **Dispensado de registro de ponto: Não → Sim**, e quem pediu | ☐ Sim ☐ Não |
| 6.3 | Clique em **Aprovar** | O pedido sai da lista | ☐ Sim ☐ Não |
| 6.4 | Abra **Colaboradores**, procure a Pessoa Fictícia 010 e clique em **Visualizar** | **Dispensado de registro de ponto: Sim**. Em **Histórico de alterações**: "Não → Sim", quem pediu, quem aprovou e quando | ☐ Sim ☐ Não |
| 6.5 | Abra a **Linha do tempo** da Pessoa Fictícia 010 | O aviso "Dispensado de registro de ponto: não gera falta nem "sem marcação"." e nenhuma falta | ☐ Sim ☐ Não |

## 7. Relatório de VA, refeição e VT × presença (só a estrutura)

**A regra de cada benefício (D5) ainda não foi definida** (pedida a você em 10/12). Sem ela, o relatório só conta os dias; a
coluna de cada benefício não aparece.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 7.1 | No menu, abra **Departamento Pessoal** › **VA, refeição e VT × presença** e vá ao mês do arquivo de ponto | Por colaborador: **Dias com marcação, Dias de trabalho, Faltas, Dias de ausência, Feriados, Dias emendados, Dias sem arquivo de ponto** e **Registro de ponto** | ☐ Sim ☐ Não |
| 7.2 | Confira a Pessoa Fictícia 001 e a Pessoa Fictícia 010 | A 001 com os dias de férias em **Dias de ausência**; a 010 com **"Dispensado"** em Registro de ponto | ☐ Sim ☐ Não |
| 7.3 | Leia o aviso acima da lista | Diz que a regra dos benefícios ainda não está nos Parâmetros | ☐ Sim ☐ Não |
| 7.4 | *(Opcional)* Clique em **CSV** | Baixa o relatório (dados fictícios) | ☐ Sim ☐ Não |
| 7.5 | **Não testar ainda:** colunas de VA, refeição e VT | Dependem da regra D5 (sua resposta). A comparação com a cobrança do fornecedor também não está aqui | — |

## 8. Para conversar no fim do teste (5 minutos)

- No novo pedido, depois de **Conferir os dias**, a linha "Corridos; fim de semana; feriados; emendados; úteis" **fica ou sai?**
- A regra D5 (VA, refeição e VT × presença): o que já dá para responder?
- **PJ e terceiros (não testar ainda):** a ficha dos PJ e o gestor de cada PJ dependem do complemento da planilha de 26/11
  (colunas amarelas, no mínimo os gestores dos PJ). O que falta para mandar?
- **Alterdata:** quando dá para mandar o relatório de férias (saldos iniciais) e a planilha com salário?

## 9. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 19/01** (a correção e o reteste são até 26/01). Os dados são
fictícios, mas mande prints só pelo e-mail da empresa.

| Passo (ex.: 4.3) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.

---

*Para a equipe (não vai para a Meire): ambiente com dados fictícios, cópia de segurança antes e depois. Antes do teste: (1)
permissões pela tela **Grupos**, com aprovação — RH: Férias e ausências (ver, criar), Saldos de férias (ver, criar), Tipos de
ausência (ver, editar), Ponto (importação de marcações) × criar; DP: Saldos de férias (ver) e Relatório de VA, refeição e VT ×
presença (ver, exportar); (2) tipos de ausência fictícios cadastrados por rh.ficticio e aprovados por rh2.ficticio — Férias
(usa o saldo, corridos, primeira aprovação RH), Afastamento médico (exige anexo, corridos, RH), Folga abonada (úteis, Gestor do
centro de custo); (3) os pedidos dos passos 3.2 e 3.5 são enviados **durante o teste**, no passo 2.7 (férias só com saldo:
antes da planilha seriam recusados), pela carga `scripts/carga-pilotos-onda2.js --etapa pedidos-meire` (prévia; depois
`--enviar`), e a primeira etapa é aprovada pela tela por outra pessoa; (4) kit **teste-onda2-meire**
gerado por `node scripts/gerar-kit-pilotos-onda2.js --pasta <fora do Git> --mes 2026-12` (NSI-237; os arquivos 04, 05 e 06 do kit;
checklist em `pilotos-onda2-preparacao.md`); (5) Meire com o usuário do DP; o Bruno usa
rh.ficticio (pede) e nunca aprova o que pediu. Se a AM-7 for decidida antes, a seção 4 muda (o DP importa, outra pessoa do
DP aprova).*
