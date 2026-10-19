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
| **Quem mais participa** | Algumas ações vão para a aprovação de outra pessoa (a Ivonilda ou outra pessoa do RH). Combine com ela um horário em que as duas possam estar no sistema |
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

Use a planilha dos colaboradores preparada a partir do relatório do Alterdata.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, clique em **Importar colaboradores** | A tela de importação, com o botão para escolher o arquivo | ☐ Sim ☐ Não |
| 2.2 | Escolha a planilha e clique em **Ver prévia** | A prévia: total de linhas, quantas são novas, quantas têm erro, e uma amostra das primeiras linhas. Nada é gravado nesta etapa | ☐ Sim ☐ Não |
| 2.3 | Desça até **Relatório: erros e avisos** | A lista de cada problema com a linha e a coluna da planilha. **Erro** impede a carga; **aviso** só pede atenção (exemplos de aviso: admissão em data futura, centro de custo que não está na lista do Vértice) | ☐ Sim ☐ Não |
| 2.4 | Se houver erro: corrija a planilha e envie de novo | Os erros corrigidos somem. Com qualquer erro, nada é gravado (a carga é tudo ou nada) | ☐ Sim ☐ Não |
| 2.5 | Sem erros, clique em **Enviar a carga para conferência** | Mensagem de que a carga foi para conferência. Você não aprova a sua própria carga | ☐ Sim ☐ Não |
| 2.6 | Peça à Ivonilda (ou outra pessoa do RH) para abrir **Aprovações** e conferir a carga | Ela vê uma amostra sorteada das linhas, por empresa, para conferir com o relatório original, e aprova | ☐ Sim ☐ Não |
| 2.7 | Depois da aprovação, abra **Colaboradores** | Os colaboradores da planilha aparecem na lista | ☐ Sim ☐ Não |
| 2.8 | Envie a mesma planilha de novo e veja a prévia | As linhas aparecem como "já cadastradas, iguais": nada é duplicado | ☐ Sim ☐ Não |

## 3. Cadastro de colaboradores

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | Em **Colaboradores**, procure uma pessoa pelo nome na busca e aperte Enter | A lista mostra só quem tem aquele nome | ☐ Sim ☐ Não |
| 3.2 | Clique em **Filtros** e filtre por regime (ex.: PJ) ou por situação | A lista mostra só quem atende ao filtro. **Limpar filtros** volta à lista completa | ☐ Sim ☐ Não |
| 3.3 | Clique em **CSV** | Baixa um arquivo com as linhas e colunas que estão na tela | ☐ Sim ☐ Não |
| 3.4 | Clique em **Visualizar** numa pessoa | Os dados da pessoa, com o CPF completo (você tem permissão para ver o CPF) | ☐ Sim ☐ Não |
| 3.5 | Clique em **Editar**, troque o turno e salve | Mensagem de que a alteração foi para aprovação. **Os dados só mudam depois de aprovados** | ☐ Sim ☐ Não |
| 3.6 | No menu, abra **Aprovações** e depois **Minhas solicitações** | O seu pedido aparece como pendente, com o que muda (de → para) | ☐ Sim ☐ Não |
| 3.7 | Peça à pessoa do RH para aprovar. Depois abra o colaborador de novo | O turno novo aparece | ☐ Sim ☐ Não |
| 3.8 | Em **Colaboradores**, clique em **Novo colaborador** e preencha os campos. No **Centro de custo**, digite parte do código ou do nome e escolha da lista | O sistema só aceita centro de custo da lista. Ao salvar, o cadastro vai para aprovação | ☐ Sim ☐ Não |
| 3.9 | Digite no **Centro de custo** um código que não existe e tente salvar | Aparece a mensagem "Escolha um centro de custo ativo da cópia dos centros de custo" no campo | ☐ Sim ☐ Não |
| 3.10 | Abra um colaborador e clique em **Desligar** | O sistema pede confirmação. Confirmando, o desligamento vai para aprovação do gestor do centro de custo da pessoa (sem gestor, vai para o RH) | ☐ Sim ☐ Não |

## 4. Histórico de alterações

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Abra o colaborador que você alterou no passo 3.5 e desça até **Histórico de alterações** | A alteração mais recente no topo: o que mudou (de → para), quando, quem pediu e quem aprovou | ☐ Sim ☐ Não |
| 4.2 | Abra um colaborador que veio pela planilha | O histórico mostra "Carga inicial", com o nome do arquivo | ☐ Sim ☐ Não |

## 5. Empresas do grupo e checagem do eSocial

Use os arquivos XML baixados do portal do eSocial (admissão, desligamento e remuneração), como o DP já faz hoje.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | No menu, abra **Empresas do grupo** | A lista com o código de cada empresa e o CNPJ. Confira se está certa. Uma inclusão ou correção vai para aprovação do RH | ☐ Sim ☐ Não |
| 5.2 | No menu, abra **Checagem eSocial**, escolha os arquivos XML e clique em **Checar** | O resultado da checagem: as diferenças entre o eSocial e o cadastro (ex.: admitido sem o evento de admissão, desligado sem o evento de desligamento) | ☐ Sim ☐ Não |
| 5.3 | Confira duas ou três diferenças com o que você sabe da folha | As diferenças fazem sentido. A checagem **não altera** o cadastro | ☐ Sim ☐ Não |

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
