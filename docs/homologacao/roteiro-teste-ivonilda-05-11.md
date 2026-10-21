# Roteiro de teste do PeopleFlow — Ivonilda (RH) — 05/11/2026

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 9).

Não precisa fazer tudo de uma vez. Pode parar e continuar depois do ponto em que parou.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | O mesmo do teste da Meire (o TI informa). Abra no Google Chrome ou no Microsoft Edge |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Seu acesso** | Você recebe um e-mail do PeopleFlow com um link e uma senha provisória. No primeiro acesso, o sistema pede uma senha nova. Se o e-mail não chegar, veja logo abaixo |
| **Quem mais participa** | Toda mudança que você pedir vai para a aprovação de **outra pessoa do RH**: quem pede não aprova o próprio pedido. Combine antes quem será essa pessoa e um horário em que as duas possam estar no sistema. Ela também recebe o acesso por e-mail |
| **Dados do teste** | Os dados vêm da folha, mas o **CPF e o salário** de cada pessoa são trocados por valores de teste (decisão de 19/10). Os outros campos ficam como na folha. Por isso o CPF e o salário que aparecem no sistema não batem com os documentos: é esperado. Se a ligação com o Vértice ainda não estiver pronta, os centros de custo são de teste (ex.: "Filial Fictícia Centro") |
| **Tempo previsto** | Cerca de 2 horas |

### Se o e-mail do PeopleFlow não chegar

O e-mail com o link e a senha provisória depende de um serviço do TI, previsto para 29/10. **Sem ele, o teste não começa.**

- Se o e-mail não chegar, avise o Bruno. O administrador do sistema pode **reenviar o e-mail de acesso** pela tela de usuários.
- A senha provisória **só** chega por e-mail, para você e para a outra pessoa do RH que vai aprovar. Nunca por chat ou WhatsApp.
- No primeiro acesso, o sistema obriga a trocar a senha provisória por uma senha sua.

**Cuidado com prints de tela:** se a tela tiver CPF ou outro dado pessoal, mande o print **só pelo e-mail da empresa**,
nunca por WhatsApp.

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link do e-mail e entre com o seu e-mail e a senha provisória | O sistema pede uma senha nova. Crie a senha e a tela inicial abre | ☐ Sim ☐ Não |
| 1.2 | A outra pessoa do RH faz o mesmo com o acesso dela | Ela entra e troca a senha provisória | ☐ Sim ☐ Não |
| 1.3 | Na tela de entrada, clique em **Esqueci a senha** e informe o seu e-mail | Chega um e-mail com um link para criar outra senha | ☐ Sim ☐ Não |

## 2. Centros de custo

A lista de centros de custo vem do Vértice. No PeopleFlow ela só pode ser consultada: nenhum centro de custo é criado,
alterado ou inativado aqui.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, clique em **Centros de custo** | A lista com código (Empresa.Filial.Local.Atividade), empresa, filial, local e atividade. No alto, "Dados atualizados em" com a data e a hora | ☐ Sim ☐ Não |
| 2.2 | Procure um centro de custo pelo nome da atividade (ex.: "Recursos Humanos") e aperte Enter | A lista mostra só os que têm esse nome | ☐ Sim ☐ Não |
| 2.3 | Confira três centros de custo que você conhece | Código e nomes iguais aos do Vértice. Os inativos não aparecem | ☐ Sim ☐ Não |
| 2.4 | Clique em **CSV** | Baixa um arquivo com a lista da tela | ☐ Sim ☐ Não |

## 3. Gestores de centro de custo

O gestor do centro de custo é quem aprova desligamento, troca de função e troca de centro de custo das pessoas daquele
centro de custo. Sem gestor, o RH aprova.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | No menu, clique em **Gestores de centro de custo** | Todos os centros de custo ativos, com o gestor ou "sem gestor" | ☐ Sim ☐ Não |
| 3.2 | Clique em **Abrir** num centro de custo da área piloto | A tela do centro de custo, com o campo **Gestor** e o histórico | ☐ Sim ☐ Não |
| 3.3 | Escolha o gestor e clique em **Enviar para aprovação** | Mensagem de que foi para aprovação. A tela mostra "Aguardando aprovação (pedido de dd/mm por você)" com o link **Ver o pedido**. O gestor só muda depois de aprovado | ☐ Sim ☐ Não |
| 3.4 | Peça à outra pessoa do RH para aprovar em **Aprovações**. Depois abra a tela de novo | O gestor novo aparece. No histórico: "Gestor definido", quem pediu e quem aprovou | ☐ Sim ☐ Não |
| 3.5 | Clique em **Trocar o gestor** e veja a lista | O gestor atual não aparece na lista. Escolha outro, envie e peça a aprovação | ☐ Sim ☐ Não |
| 3.6 | Clique em **Retirar o gestor** e depois em **Cancelar** | Nada é enviado | ☐ Sim ☐ Não |
| 3.7 | Repita os passos 3.2 a 3.4 para os demais centros de custo da área piloto | Cada centro de custo fica com um, e só um, gestor | ☐ Sim ☐ Não |

## 4. Etiquetas de regime de contratação

A etiqueta diz o regime de quem não é CLT (ex.: PJ, Terceiro). CLT é o padrão e não tem etiqueta.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | No menu, clique em **Cadastros do RH** e depois em **Etiquetas de regime de contratação** | A lista das etiquetas (ex.: PJ, Terceiro) | ☐ Sim ☐ Não |
| 4.2 | Clique em **Nova etiqueta**, digite um nome (ex.: "Aprendiz") e envie | Vai para aprovação de outra pessoa do RH | ☐ Sim ☐ Não |
| 4.3 | Depois da aprovação, peça à Meire (ou abra você mesma) o cadastro de um colaborador, em **Editar** | A etiqueta nova aparece no campo **Regime de contratação** | ☐ Sim ☐ Não |
| 4.4 | Abra a etiqueta e clique em **Inativar** | O sistema pede confirmação antes de enviar. Depois de aprovado, a etiqueta deixa de aparecer nas escolhas, mas quem já tem continua com ela | ☐ Sim ☐ Não |
| 4.5 | Abra a etiqueta PJ e desça até o histórico | Mostra de onde ela veio e cada mudança, com quem pediu e quem aprovou | ☐ Sim ☐ Não |

## 5. Feriados e tipos de feriado

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | Em **Cadastros do RH**, abra **Tipos de feriado** e crie os tipos que o RH usa (ex.: Nacional, Municipal) | Cada um vai para aprovação de outra pessoa do RH e aparece na lista depois de aprovado | ☐ Sim ☐ Não |
| 5.2 | Abra **Feriados** e clique em **Novo feriado** | O formulário com nome, data, tipo e abrangência | ☐ Sim ☐ Não |
| 5.3 | Digite a data | O dia da semana aparece sozinho ao lado da data | ☐ Sim ☐ Não |
| 5.4 | Escolha a abrangência (empresa, filial ou local) e qual, e envie | As opções vêm da lista de centros de custo. Depois de aprovado, o feriado aparece na lista com o dia da semana | ☐ Sim ☐ Não |
| 5.5 | Procure o feriado na lista e filtre por tipo | A lista mostra só os feriados daquele tipo | ☐ Sim ☐ Não |

## 6. Tipos de efeito da emenda

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | Em **Cadastros do RH**, abra **Tipos de efeito da emenda** e crie um tipo com nome e descrição | Vai para aprovação; depois aparece na lista | ☐ Sim ☐ Não |
| 6.2 | Abra o tipo, clique em **Alterar**, mude a descrição e envie | Depois de aprovado, a descrição nova aparece e o histórico mostra "de → para" | ☐ Sim ☐ Não |

Os campos que dizem o efeito no ponto, no vale e nas férias ainda não estão no sistema (P-123).

## 7. Organograma

A estrutura que aparece hoje é de **demonstração**: os nomes são do cadastro, mas quem fica abaixo de quem ainda é
fictício. A estrutura real depende de uma decisão em aberto (P-78). O que se testa aqui é o funcionamento da tela.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 7.1 | No menu, clique em **Organograma** | A árvore aberta da presidência até a coordenação, com o nome, a função e o número de cada caixa (1, 1.1, 1.1.1…). Uma legenda mostra a cor de cada nível | ☐ Sim ☐ Não |
| 7.2 | Clique no **+** de uma coordenação | Abre a equipe: abaixo da coordenação, a caixa mostra só a função e a quantidade (ex.: "Conferente × 2"), sem nomes. Quem não é CLT tem a etiqueta (ex.: PJ) | ☐ Sim ☐ Não |
| 7.3 | Clique numa caixa com quantidade | Abre a lista das pessoas. Clicar num nome abre o cadastro | ☐ Sim ☐ Não |
| 7.4 | Clique em **Expandir tudo** e depois em **Retrair tudo** | Abre a árvore inteira; depois fica só a presidência | ☐ Sim ☐ Não |
| 7.5 | Posições vagas | Aparecem com "Vaga" em destaque, sem nome | ☐ Sim ☐ Não |
| 7.6 | No fim da tela, em **Nível de corte da liderança**, troque 4 por 3 e envie | Aparece "Aguardando aprovação". Depois que a outra pessoa do RH aprovar, a coordenação passa a mostrar só a função. Volte para 4 do mesmo jeito | ☐ Sim ☐ Não |

## 8. Cargos e salários

Entra neste teste **se estiver pronto até lá**: depende de uma resposta sobre como os níveis Júnior, Pleno e Sênior
ficam no cadastro de cargos (P-115). Se entrar, o Bruno manda os passos antes do teste.

## 8b. A sua parte no teste da Meire (04/11)

No teste do DP, **quem gera é o RH e quem aprova é o DP**: você envia a carga e faz o cadastro; a Meire confere e aprova. O
desligamento é do DP, e você aprova. Os passos estão no roteiro da Meire (seções 2 e 3): **Importar colaboradores** ›
**Ver prévia** › **Enviar a carga para conferência**; **Colaboradores** › **Novo colaborador** ou **Editar** › salvar; e,
em **Aprovações**, aprovar os desligamentos que ela pedir.

## 8c. Pendências (1.1-A9)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 8c.1 | Em **Aprovações**, abra a aba **Pendências** | O número de pendências na aba. Cada linha diz o tipo ("Centro de custo inativado" ou "Sem centro de custo"), o colaborador e o que fazer | ☐ Sim ☐ Não |
| 8c.2 | Clique em **Abrir o colaborador** numa pendência e troque o centro de custo | Vai para aprovação; depois de aprovado, a pendência some da lista sozinha | ☐ Sim ☐ Não |

## 8d. DE → PARA de centros de custo (1.1-A10)

A Meire (DP) mantém a tabela que converte o **Departamento do Alterdata** no centro de custo do Vértice; **você aprova**.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 8d.1 | Em **Aprovações** › **Para eu decidir**, abra o pedido da planilha do DE → PARA enviado pela Meire | O nome do arquivo, quantas correspondências são novas e alteradas e, para cada Departamento, o centro de custo de antes e o novo | ☐ Sim ☐ Não |
| 8d.2 | Aprove e abra **Cadastros do RH** › **DE → PARA de centros de custo** | A tabela com os Departamentos e os centros de custo. Você vê e exporta; quem altera é o DP | ☐ Sim ☐ Não |
| 8d.3 | Envie a carga dos colaboradores pela planilha (sem a coluna "centro de custo") e veja a prévia | "Departamento X (Alterdata) → código" na amostra; Departamento fora da tabela dá **aviso** (não impede a carga) | ☐ Sim ☐ Não |
| 8d.4 | Depois da carga aprovada, abra **Aprovações** › **Pendências** | Os colaboradores cujo Departamento não estava na tabela aparecem como **Sem centro de custo**; completar pelo cadastro (vai para aprovação) faz a pendência sumir | ☐ Sim ☐ Não |

## 8e. Cargos da tabela de funções do Alterdata (1.1-A13)

A tabela de funções da Meire (salva como .xlsx) vira a tabela de cargos. O nível vem do fim do nome (JUNIOR, PLENO,
SENIOR…); o que não tem nível no nome fica marcado para você revisar. A carga não traz salário nem departamento.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 8e.0 | Antes da carga: abra a **Função.xls** da Meire no Excel e use **Arquivo › Salvar como › Pasta de Trabalho do Excel (.xlsx)**. O sistema não aceita o .xls antigo | O arquivo .xlsx salvo, com as colunas Código Função, Função e CBO | ☐ Sim ☐ Não |
| 8e.1 | Em **Cargos e salários**, clique em **Carregar funções do Alterdata**, escolha a tabela e clique em **Conferir planilha** | A prévia: total de linhas, novas, repetidas (contadas uma vez) e quantas estão marcadas para revisar o nível. Nada é gravado | ☐ Sim ☐ Não |
| 8e.2 | Marque **Mostrar só as marcadas para revisar o nível** e escolha o nível de cada uma (ou **Sem nível (confirmado)**) | Só as marcadas aparecem (ex.: MASTER, APRENDIZ, MOTORISTA A). Sem revisar todas, o envio não sai | ☐ Sim ☐ Não |
| 8e.3 | Clique em **Enviar para aprovação** | Um único pedido. Outra pessoa do RH abre o pedido, confere cada código (cargo, nível e CBO) e aprova | ☐ Sim ☐ Não |
| 8e.4 | Depois de aprovado, abra **Cargos e salários** | Os cargos aparecem com **Sem departamento**. Abra um, clique em **Alterar**, informe o departamento e envie | ☐ Sim ☐ Não |
| 8e.5 | Envie a mesma tabela de novo | Tudo "Igual (nada muda)": nada é duplicado | ☐ Sim ☐ Não |

## 8f. Organograma e nível do colaborador (1.1-C1 + C2)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 8f.1 | Abra **Organograma** | Abre em **Posição ocupada**: só quem ocupa; vagas sem subordinados não aparecem | ☐ Sim ☐ Não |
| 8f.2 | Marque **Quadro aprovado** | Aparecem as vagas e o aviso **"Quadro aprovado fictício"**; abaixo da coordenação, a quantidade soma as vagas da mesma função (ex.: "× 2 (1 vaga)") | ☐ Sim ☐ Não |
| 8f.3 | Abra um colaborador › **Editar** › escolha o **Nível** (Júnior, Pleno ou Sênior) e salve | Vai para aprovação, como a troca de função (gestor do centro de custo; sem gestor, o DP). Aprovado, o detalhe mostra o nível | ☐ Sim ☐ Não |
| 8f.4 | Volte ao **Organograma** e abra a coordenação desse colaborador | A caixa mostra **"Função – Nível"** com a quantidade | ☐ Sim ☐ Não |

## 9. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 10/11** (três dias úteis depois do teste).

| Passo (ex.: 3.3) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.
