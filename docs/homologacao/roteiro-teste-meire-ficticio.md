# Roteiro de teste do PeopleFlow — Meire (Departamento Pessoal) — versão com dados FICTÍCIOS (kit `gerar-kit-teste-meire.js`)

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 9).

Não precisa fazer tudo de uma vez. Pode parar e continuar depois do ponto em que parou.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | https://ntang-07000078.serbom.com.br:8443 — abra no Google Chrome ou no Microsoft Edge, num computador **ligado à rede da empresa**. Fora da rede da empresa o endereço não abre |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Seu acesso** | O **Bruno** repassa para você, pelo e-mail da empresa, o e-mail de acesso do PeopleFlow, com um link e uma senha provisória (veja logo abaixo) |
| **Dados do teste** | **Todos os dados são inventados**: pessoas, CPFs, CNPJs, empresas (FIC-01 a FIC-04) e centros de custo. Nenhum dado da folha entra neste teste. Por isso nada do que aparece no sistema bate com os documentos do DP: é esperado |
| **Arquivos do teste** | Na pasta **teste-meire**, que o Bruno entrega. O arquivo **00-LEIA-ME.txt** diz a ordem. Não há nada carregado no sistema: carregar os arquivos faz parte do teste |
| **Quem mais participa** | A **Ivonilda (RH)** envia a carga, cadastra e aprova o que é do RH; **você aprova** o que é do DP. O desligamento é seu, e o RH aprova. Combine com ela um horário em que as duas possam estar no sistema |
| **Tempo previsto** | Cerca de 2 horas |

### O e-mail do PeopleFlow

Neste teste, os e-mails do PeopleFlow (acesso e "Esqueci a senha") **não vão direto para a sua caixa**: caem numa caixa
de teste, e o **Bruno repassa para você pelo e-mail da empresa**. Nos passos 1.1 e 1.4, avise o Bruno e aguarde o
e-mail dele.

- O Bruno encaminha cada e-mail de acesso **só para a dona dele** e o apaga da caixa de teste logo em seguida.
- A senha provisória vale por 24 horas. Se passar do prazo, avise o Bruno: o administrador do sistema reenvia o e-mail de acesso.
- No primeiro acesso, o sistema obriga a trocar a senha provisória por uma senha sua.
- Nunca mande senha por chat ou WhatsApp.

**Prints de tela:** os dados são inventados, mas mande os prints pelo e-mail da empresa, junto com este documento.

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link do e-mail que o Bruno repassou e entre com o seu e-mail e a senha provisória | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (o sistema mostra as regras: de 12 a 200 caracteres, com letra maiúscula, letra minúscula, número e caractere especial, sem a parte do seu e-mail antes do "@") | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |
| 1.3 | Saia (botão **Sair**, no alto à direita) e entre de novo com a senha nova | Entra normalmente | ☐ Sim ☐ Não |
| 1.4 | Na tela de entrada, clique em **Esqueci a senha** e informe o seu e-mail. Avise o Bruno | O Bruno repassa o e-mail com um link para criar outra senha assim que ele chegar. **O link vale 30 minutos e só pode ser usado uma vez.** Use o link e crie a senha | ☐ Sim ☐ Não |

## 2. Empresas do grupo

Arquivo: **01-empresas-do-grupo-ficticias.xlsx** (4 empresas inventadas). As empresas precisam estar cadastradas antes da
carga dos colaboradores (seção 4) e da checagem do eSocial (seção 7).

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Empresas do grupo** e cadastre as 4 empresas do arquivo, uma de cada vez: **código**, **nome**, tipo do empregador **Pessoa jurídica (CNPJ)** e o **CNPJ completo do estabelecimento** (a última coluna do arquivo). A raiz do CNPJ (empregador) o sistema tira do CNPJ completo | Cada inclusão vai para aprovação do RH. A Ivonilda aprova | ☐ Sim ☐ Não |
| 2.2 | Depois das aprovações, confira a lista | As 4 empresas aparecem. **FIC-03 e FIC-04** dividem a raiz do CNPJ (matriz e filial) e têm CNPJs completos diferentes | ☐ Sim ☐ Não |

## 3. DE → PARA de centros de custo

Arquivo: **02-de-para-departamentos.xlsx**. O relatório do Alterdata traz o **Departamento**, não o centro de custo do
Vértice. A tabela **DE → PARA** diz, para cada Departamento, qual é o centro de custo. **Você (DP) mantém** a tabela; o
**RH aprova**. Neste teste, um simulador com centros de custo inventados faz o papel do Vértice.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | No menu, abra **Cadastros do RH** › **DE → PARA de centros de custo** › **Carregar planilha**, escolha o arquivo e clique em **Conferir planilha** | A prévia: 8 linhas, cada uma como **Nova**. Nada é gravado nesta etapa | ☐ Sim ☐ Não |
| 3.2 | Clique em **Enviar para aprovação** | Um único pedido para a planilha inteira. A Ivonilda (RH) aprova; depois disso a tabela aparece na lista | ☐ Sim ☐ Não |
| 3.3 | Na lista, use **Nova correspondência** para incluir um Departamento inventado, ou **Visualizar** › **Editar** para trocar o centro de custo de um | Cada mudança vai para aprovação do RH e fica no histórico | ☐ Sim ☐ Não |

## 4. Carga dos colaboradores pela planilha

Arquivo: **03-colaboradores-ficticios.xlsx** (30 pessoas inventadas, nas empresas FIC-01 e FIC-02, no formato do
relatório do Alterdata: com o Departamento e sem o centro de custo). Quem **envia** a planilha é a **Ivonilda (RH)**; quem
**confere e aprova** o lote é **você (DP)**. Quem envia não aprova.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Combine com a Ivonilda: ela abre **Importar colaboradores**, marca a origem **Dados fictícios de teste**, escolhe a planilha e clica em **Ver prévia** | Ela vê a prévia: 30 linhas novas, sem erro, e uma amostra. Nada é gravado nesta etapa | ☐ Sim ☐ Não |
| 4.2 | A Ivonilda confere **Relatório: erros e avisos** e clica em **Enviar a carga para conferência** | **Erro** impediria a carga (a carga é tudo ou nada). **Aviso** só pede atenção: duas pessoas têm um Departamento que não está no DE → PARA e aparecem com o aviso "sem correspondência no DE → PARA" | ☐ Sim ☐ Não |
| 4.3 | Você abre **Aprovações** › **Para eu decidir** e abre a carga | Uma amostra sorteada das linhas, por empresa, para conferir com a planilha. Na coluna **Centro de custo**: "Departamento X (Alterdata) → código" | ☐ Sim ☐ Não |
| 4.4 | Confira as linhas da amostra com a planilha (nome, matrícula, admissão, função, departamento, centro de custo, turno): em cada linha, clique em **Correta** (ou **Errada**). Depois volte ao pedido e aprove | A amostra tem 6 linhas (4 da FIC-01 e 2 da FIC-02). Com todas conferidas, a carga é gravada. Se uma linha da amostra estiver errada, o sistema pede para conferir todas | ☐ Sim ☐ Não |
| 4.5 | Abra **Colaboradores** | As 30 pessoas da planilha aparecem na lista (matrículas KIT-001 a KIT-030) | ☐ Sim ☐ Não |
| 4.6 | Peça à Ivonilda para abrir **Aprovações** › **Pendências** | As duas pessoas sem correspondência no DE → PARA estão lá, sem centro de custo, para o RH completar | ☐ Sim ☐ Não |
| 4.7 | Peça à Ivonilda para enviar a mesma planilha de novo e ver a prévia | As linhas aparecem como "já cadastradas, iguais": nada é duplicado | ☐ Sim ☐ Não |

**Tabela de funções:** a Ivonilda também carrega o arquivo **04-funcoes-alterdata-ficticia.xlsx** em **Cargos e
salários**, e quem aprova é o **Bruno** (a carga precisa de outra pessoa do RH para aprovar, e neste ambiente de teste o RH só tem a Ivonilda e o usuário de teste do Bruno). Antes de enviar, a tela pede para a Ivonilda escolher o nível de 8 funções marcadas. Você não precisa fazer nada nessa parte.

## 5. Cadastro de colaboradores

O **RH cadastra e altera**; **você aprova** o que não é de gestão. Cargo (função) e centro de custo vão também ao gestor
do centro de custo (sem gestor, a você). O **desligamento é seu**, e quem aprova é o gestor e o RH.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | Em **Colaboradores**, procure uma pessoa pelo nome na busca (ex.: "Pessoa Fictícia K007", como está na planilha 03) e aperte Enter | A lista mostra só quem tem aquele nome | ☐ Sim ☐ Não |
| 5.2 | Clique em **Filtros** e filtre por situação **Afastado** | A lista mostra só as duas pessoas afastadas. **Limpar filtros** volta à lista completa | ☐ Sim ☐ Não |
| 5.3 | Clique em **CSV** | Baixa um arquivo com as linhas e colunas que estão na tela | ☐ Sim ☐ Não |
| 5.4 | Clique em **Visualizar** numa pessoa | Os dados da pessoa, com o CPF completo. Não aparecem os botões **Editar** nem **Novo colaborador** (quem cadastra é o RH) | ☐ Sim ☐ Não |
| 5.5 | Peça à Ivonilda para trocar o turno dessa pessoa (**Editar** › salvar) | Para ela: mensagem de que a alteração foi para aprovação. **Os dados só mudam depois de aprovados** | ☐ Sim ☐ Não |
| 5.6 | Você abre **Aprovações** › **Para eu decidir** e abre o pedido | O que muda (de → para), quem pediu. Aprove | ☐ Sim ☐ Não |
| 5.7 | Abra o colaborador de novo | O turno novo aparece | ☐ Sim ☐ Não |
| 5.8 | Peça à Ivonilda para cadastrar um colaborador novo (**Novo colaborador**), com dados inventados, escolhendo o **Centro de custo** da lista | O cadastro vai para aprovação. Neste ambiente de teste nenhum centro de custo tem gestor, então **o pedido vai só para você**. O sistema só aceita centro de custo da lista | ☐ Sim ☐ Não |
| 5.9 | Aprove o cadastro em **Aprovações** | Depois de todas as aprovações, o colaborador aparece na lista | ☐ Sim ☐ Não |
| 5.10 | Abra um colaborador e clique em **Desligar** | O sistema pede confirmação. Confirmando, o desligamento vai para aprovação do gestor do centro de custo da pessoa **e do RH** (sem gestor, só do RH). Você não aprova o seu próprio pedido | ☐ Sim ☐ Não |
| 5.11 | *(Opcional)* Peça à Ivonilda para trocar o turno de outra pessoa. Em **Aprovações** › **Para eu decidir**, abra o pedido, clique em **Reprovar** e escreva o motivo | A Ivonilda abre **Aprovações** › **Minhas solicitações** e vê o pedido reprovado, com o motivo que você escreveu. O turno da pessoa não muda | ☐ Sim ☐ Não |

## 6. Histórico de alterações

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | Abra o colaborador alterado no passo 5.5 e desça até **Histórico de alterações** | A alteração mais recente no topo: o que mudou (de → para), quando, quem pediu (a Ivonilda) e quem aprovou (você) | ☐ Sim ☐ Não |
| 6.2 | Abra um colaborador que veio pela planilha | O histórico mostra "Carga inicial", com o nome do arquivo | ☐ Sim ☐ Não |

## 7. Checagem do eSocial

Pasta: **05-esocial-xml** (36 arquivos XML inventados: admissão S-2200, desligamento S-2299 e remuneração S-1200, das
mesmas pessoas da planilha). Faça esta parte **depois** da carga (seção 4).

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 7.1 | No menu, abra **Checagem eSocial**, marque a origem **XML fictícios de teste**, escolha **todos os arquivos da pasta juntos** e clique em **Checar** | O resultado: quantos arquivos foram lidos e as diferenças entre o eSocial e o cadastro (ex.: admitido sem o evento de admissão, função diferente, data de admissão diferente) | ☐ Sim ☐ Não |
| 7.2 | Confira cada diferença com a planilha **03-colaboradores-ficticios.xlsx** e com o XML da pessoa | As diferenças fazem sentido. Anote quantas apareceram e de quais matrículas. A checagem **não altera** o cadastro | ☐ Sim ☐ Não |
| 7.3 | Confira os **avisos** do relatório | Um desligamento (S-2299) de uma pessoa que está ativa no cadastro aparece como **aviso** (a classificação desse caso ainda está em aberto), não como diferença. Os arquivos de remuneração (S-1200) avisam que a comparação de salário ainda não é feita | ☐ Sim ☐ Não |

## 8. No celular (opcional)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 8.1 | Abra o mesmo endereço no celular, conectado à rede da empresa, e entre (se não abrir no celular, anote e siga: não impede o resto do teste) | O menu fica no botão ☰. As listas aparecem em cartões, sem precisar arrastar para o lado | ☐ Sim ☐ Não |

## 9. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 09/11** (três dias úteis depois do teste).

| Passo (ex.: 5.5) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.
