# Roteiro de teste do PeopleFlow — Meire (Departamento Pessoal) — 04/11/2026

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 7).

Não precisa fazer tudo de uma vez. Pode parar e continuar depois do ponto em que parou.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | O TI informa o endereço até o dia do teste. Abra no Google Chrome ou no Microsoft Edge |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Seu acesso** | Você recebe um e-mail do PeopleFlow com um link e uma senha provisória. Se o e-mail não chegar, veja logo abaixo |
| **Dados do teste** | Os dados vêm da folha, mas o **CPF e o salário** de cada pessoa são trocados por valores de teste (decisão de 19/10). Os outros campos ficam como na folha. Por isso o CPF e o salário que aparecem no sistema não batem com os documentos: é esperado |
| **Quem mais participa** | A **Ivonilda (RH)** envia a carga e cadastra; **você aprova**. O desligamento é seu, e o RH aprova. Combine com ela um horário em que as duas possam estar no sistema |
| **Tabela de funções** | A sua **Função.xls** tem de ser salva como **.xlsx** no Excel (Arquivo › Salvar como › Pasta de Trabalho do Excel) antes de a Ivonilda carregar os cargos: o sistema não aceita o .xls antigo |
| **Tempo previsto** | Cerca de 2 horas |

### Se o e-mail do PeopleFlow não chegar

O e-mail com o link e a senha provisória depende de um serviço do TI, previsto para 29/10. **Sem ele, o teste não começa.**

- Se o e-mail não chegar, avise o Bruno. O administrador do sistema pode **reenviar o e-mail de acesso** pela tela de usuários.
- A senha provisória **só** chega por e-mail, para você e para a pessoa do RH que participa do teste. Nunca por chat ou WhatsApp.
- No primeiro acesso, o sistema obriga a trocar a senha provisória por uma senha sua.

**Cuidado com prints de tela:** se a tela tiver CPF, salário ou outro dado pessoal, mande o print **só pelo e-mail da
empresa**, nunca por WhatsApp.

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link do e-mail e entre com o seu e-mail e a senha provisória | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (o sistema mostra as regras: tamanho mínimo, letras e números) | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |
| 1.3 | Saia (botão **Sair**, no alto à direita) e entre de novo com a senha nova | Entra normalmente | ☐ Sim ☐ Não |
| 1.4 | Na tela de entrada, clique em **Esqueci a senha** e informe o seu e-mail | Chega um e-mail com um link para criar outra senha. Use o link e crie a senha | ☐ Sim ☐ Não |

## 2. Carga dos colaboradores pela planilha

Quem **envia** a planilha é a **Ivonilda (RH)**; quem **confere e aprova** o lote é **você (DP)**. Quem envia não aprova.
A planilha é a dos colaboradores preparada a partir do relatório do Alterdata.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | Combine com a Ivonilda: ela abre **Importar colaboradores**, escolhe a planilha e clica em **Ver prévia** | Ela vê a prévia: total de linhas, quantas são novas, quantas têm erro e uma amostra. Nada é gravado nesta etapa | ☐ Sim ☐ Não |
| 2.2 | A Ivonilda confere **Relatório: erros e avisos** e, sem erros, clica em **Enviar a carga para conferência** | **Erro** impede a carga (ela corrige a planilha e envia de novo; a carga é tudo ou nada). **Aviso** só pede atenção (ex.: admissão em data futura, centro de custo que não está na lista do Vértice) | ☐ Sim ☐ Não |
| 2.3 | Você abre **Aprovações** › **Para eu decidir** e abre a carga | Uma amostra sorteada das linhas, por empresa, para conferir com o relatório original, e o aviso **"CPF e salário embaralhados (P-112)"** | ☐ Sim ☐ Não |
| 2.4 | Confira as linhas da amostra e aprove. **O CPF e o salário não batem com o relatório de propósito** (são embaralhados nos testes): confira nome, matrícula, admissão, função, centro de custo, departamento e turno | A carga é gravada. Se uma linha da amostra estiver errada, o sistema pede para conferir todas | ☐ Sim ☐ Não |
| 2.5 | Abra **Colaboradores** | Os colaboradores da planilha aparecem na lista | ☐ Sim ☐ Não |
| 2.6 | Peça à Ivonilda para enviar a mesma planilha de novo e ver a prévia | As linhas aparecem como "já cadastradas, iguais": nada é duplicado | ☐ Sim ☐ Não |

## 2b. DE → PARA de centros de custo (1.1-A10)

O relatório do Alterdata traz o **Departamento**, não o centro de custo do Vértice. A tabela **DE → PARA** diz, para cada
Departamento, qual é o centro de custo. **Você (DP) mantém** a tabela; o **RH aprova**. Faça esta parte **antes** da carga
dos colaboradores (seção 2), com a tabela que você conferiu a partir da lista do Vértice.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2b.1 | No menu, abra **Cadastros do RH** › **DE → PARA de centros de custo** › **Carregar planilha**, escolha a planilha (colunas **Departamento** e **Centro de custo**) e clique em **Conferir planilha** | A prévia: cada linha como **Nova**, **Alterada**, **Igual** ou **Erro**. Nada é gravado nesta etapa | ☐ Sim ☐ Não |
| 2b.2 | Se houver linha com **Erro** (centro de custo que não está ativo no Vértice, Departamento repetido), corrija a planilha e confira de novo | Com erro, o botão de envio não aparece | ☐ Sim ☐ Não |
| 2b.3 | Sem erro, clique em **Enviar para aprovação** | Um único pedido para a planilha inteira. A Ivonilda (RH) aprova; depois disso a tabela aparece na lista | ☐ Sim ☐ Não |
| 2b.4 | Na lista, use **Nova correspondência** para incluir um Departamento ou **Visualizar** › **Editar** para trocar o centro de custo de um | Cada mudança vai para aprovação do RH e fica no histórico | ☐ Sim ☐ Não |
| 2b.5 | Na carga dos colaboradores (seção 2), peça à Ivonilda para conferir a amostra da prévia | Na coluna **Centro de custo**: "Departamento X (Alterdata) → código". Departamento que não está na tabela: **aviso** "sem correspondência no DE → PARA"; o colaborador entra sem centro de custo e aparece em **Aprovações** › **Pendências** para o RH completar | ☐ Sim ☐ Não |

## 3. Cadastro de colaboradores

O **RH cadastra e altera**; **você aprova** o que não é de gestão. Cargo (função) e centro de custo vão também ao gestor
do centro de custo (sem gestor, a você). O **desligamento é seu**, e quem aprova é o gestor e o RH.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | Em **Colaboradores**, procure uma pessoa pelo nome na busca e aperte Enter | A lista mostra só quem tem aquele nome | ☐ Sim ☐ Não |
| 3.2 | Clique em **Filtros** e filtre por regime (ex.: PJ) ou por situação | A lista mostra só quem atende ao filtro. **Limpar filtros** volta à lista completa | ☐ Sim ☐ Não |
| 3.3 | Clique em **CSV** | Baixa um arquivo com as linhas e colunas que estão na tela | ☐ Sim ☐ Não |
| 3.4 | Clique em **Visualizar** numa pessoa | Os dados da pessoa, com o CPF completo. Não aparecem os botões **Editar** nem **Novo colaborador** (quem cadastra é o RH) | ☐ Sim ☐ Não |
| 3.5 | Peça à Ivonilda para trocar o turno dessa pessoa (**Editar** › salvar) | Para ela: mensagem de que a alteração foi para aprovação. **Os dados só mudam depois de aprovados** | ☐ Sim ☐ Não |
| 3.6 | Você abre **Aprovações** › **Para eu decidir** e abre o pedido | O que muda (de → para), quem pediu. Aprove | ☐ Sim ☐ Não |
| 3.7 | Abra o colaborador de novo | O turno novo aparece | ☐ Sim ☐ Não |
| 3.8 | Peça à Ivonilda para cadastrar um colaborador novo (**Novo colaborador**), escolhendo o **Centro de custo** da lista | O cadastro vai para aprovação: a sua e, se o centro de custo tiver gestor, a do gestor. O sistema só aceita centro de custo da lista | ☐ Sim ☐ Não |
| 3.9 | Aprove o cadastro em **Aprovações** | Depois de todas as aprovações, o colaborador aparece na lista | ☐ Sim ☐ Não |
| 3.10 | Abra um colaborador e clique em **Desligar** | O sistema pede confirmação. Confirmando, o desligamento vai para aprovação do gestor do centro de custo da pessoa **e do RH** (sem gestor, só do RH). Você não aprova o seu próprio pedido | ☐ Sim ☐ Não |

## 4. Histórico de alterações

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Abra o colaborador alterado no passo 3.5 e desça até **Histórico de alterações** | A alteração mais recente no topo: o que mudou (de → para), quando, quem pediu (a Ivonilda) e quem aprovou (você) | ☐ Sim ☐ Não |
| 4.2 | Abra um colaborador que veio pela planilha | O histórico mostra "Carga inicial", com o nome do arquivo | ☐ Sim ☐ Não |

## 5. Empresas do grupo e checagem do eSocial

Use os arquivos XML baixados do portal do eSocial (admissão, desligamento e remuneração), como o DP já faz hoje.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | No menu, abra **Empresas do grupo** e confira as 6 empresas da folha (cadastradas antes do teste, pela tela) | Para cada código: o **empregador** (raiz do CNPJ; no 00006, o CPF aparece mascarado) e o **estabelecimento** (CNPJ completo da matriz ou da filial; no 00006, o CAEPF, se houver). 00001/00002 e 00004/00005 dividem a raiz e têm CNPJs completos diferentes. Uma inclusão ou correção vai para aprovação do RH. Empresa nova com CNPJ alfanumérico (letras, ex.: a VSA Associação) é aceita do mesmo jeito | ☐ Sim ☐ Não |
| 5.2 | No menu, abra **Checagem eSocial**, escolha os arquivos XML e clique em **Checar** | O resultado da checagem: as diferenças entre o eSocial e o cadastro (ex.: admitido sem o evento de admissão, desligado sem o evento de desligamento). O aviso "CPF embaralhado (P-112)" aparece: o CPF do XML é embaralhado do mesmo jeito que o da carga, e os dois continuam casando | ☐ Sim ☐ Não |
| 5.3 | Confira duas ou três diferenças com o que você sabe da folha | As diferenças fazem sentido. A checagem **não altera** o cadastro | ☐ Sim ☐ Não |
| 5.4 | Procure o aviso **"Empresa ambígua"** | Só aparece quando o XML não traz o estabelecimento e a raiz tem dois códigos (ex.: 00001/00002) e, no desligamento (S-2299), nem o CPF + matrícula achou uma pessoa só entre esses códigos (P-144). Nesse caso o arquivo **não é comparado**. Anote quantos apareceram | ☐ Sim ☐ Não |

## 6. No celular (opcional)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | Abra o mesmo endereço no celular, conectado à rede da empresa, e entre | O menu fica no botão ☰. As listas aparecem em cartões, sem precisar arrastar para o lado | ☐ Sim ☐ Não |

## 7. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 09/11** (três dias úteis depois do teste).

| Passo (ex.: 3.5) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.
