# Roteiro de teste do PeopleFlow — Meire (Departamento Pessoal) — 04/11/2026 — dados reais

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 8).

Não precisa fazer tudo de uma vez. Pode parar e continuar depois do ponto em que parou.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | https://ntang-07000078.serbom.com.br:8443 — abra no Google Chrome ou no Microsoft Edge, num computador da empresa **ligado à rede por cabo**. Fora da rede da empresa (e no celular) o endereço não abre |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Seu acesso** | O **Bruno** encaminha para você, pelo e-mail da empresa, **só o link de acesso**. A **senha provisória ele entrega pessoalmente** (veja logo abaixo) |
| **Dados do teste** | **Os dados são reais**: as empresas do grupo, a tabela de funções e os **494 colaboradores da folha** (com o CPF do seu relatório de ativos). Por isso, o que aparece no sistema deve bater com o Alterdata. O que ainda falta aparece num aviso **"Aguardando"** no alto da tela, dizendo o que falta, de quem e de onde |
| **Cuidado com os dados** | Como os dados são reais, **não altere nem desligue ninguém de verdade** neste teste: as alterações deste roteiro são pedidas e depois **reprovadas** (o dado não muda). Não mande prints nem arquivos com CPF ou salário por chat ou WhatsApp — só pelo e-mail da empresa, para o Bruno |
| **Arquivos do eSocial** | Os **2 .zip de agosto/2026** que você baixou do portal do eSocial, exatamente como vieram (sem abrir, sem renomear, sem juntar). Eles ficam só no seu computador da empresa: não mande por e-mail nem por chat |
| **Quem mais participa** | A **Ivonilda (RH)** pede as alterações do RH; **você aprova ou reprova** o que é do DP. Combine com ela um horário em que as duas possam estar no sistema |
| **Tempo previsto** | Cerca de 1h45 |

### O acesso e o e-mail do PeopleFlow

Neste teste, os e-mails do PeopleFlow (acesso e "Esqueci a senha") **não vão direto para a sua caixa**: caem numa caixa
de teste, e o **Bruno repassa para você pelo e-mail da empresa**. Nos passos 1.1 e 1.4, avise o Bruno e aguarde.

- **Acesso (passo 1.1):** o Bruno encaminha **só o link**, só para você. A **senha provisória** ele entrega
  **pessoalmente**: senha nunca vai por e-mail nem por chat.
- **Esqueci a senha (passo 1.4):** o Bruno encaminha o link do e-mail só para você.
- O Bruno apaga cada e-mail da caixa de teste logo depois de repassar.
- A senha provisória vale por 24 horas. Se passar do prazo, avise o Bruno: o administrador do sistema reenvia o acesso.
- No primeiro acesso, o sistema obriga a trocar a senha provisória por uma senha sua.

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link que o Bruno encaminhou e entre com o seu e-mail e a senha provisória que ele entregou pessoalmente | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (o sistema mostra as regras: de 12 a 200 caracteres, com letra maiúscula, letra minúscula, número e caractere especial, sem a parte do seu e-mail antes do "@") | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |
| 1.3 | Saia (botão **Sair**, no alto à direita) e entre de novo com a senha nova | Entra normalmente | ☐ Sim ☐ Não |
| 1.4 | Na tela de entrada, clique em **Esqueci a senha** e informe o seu e-mail. Avise o Bruno | O Bruno encaminha o link para criar outra senha assim que ele chegar. **O link vale 30 minutos e só pode ser usado uma vez.** Use o link e crie a senha | ☐ Sim ☐ Não |
| 1.5 | *(Opcional)* No alto à direita, clique no botão do **sol** | A tela fica clara. O botão da **lua** volta ao escuro. A escolha fica guardada no seu navegador | ☐ Sim ☐ Não |

## 2. O que ainda falta no sistema (lista "Aguardando")

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Situação do projeto** | A lista **"Aguardando"**: o que falta, de quem, de onde e desde quando (ex.: centros de custo do Vértice; dados do funcionário da 00006; CPF dos PJ e Terceiros; funções sem nível) | ☐ Sim ☐ Não |
| 2.2 | Confira os itens que dependem de você (de quem: **Meire**) | Estão certos? Se faltar algum ou se algum já foi resolvido, anote na seção 8 | ☐ Sim ☐ Não |

## 3. Empresas do grupo

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | No menu, abra **Empresas do grupo** | As **6 empresas (00001 a 00006)**, com código, nome e inscrição do estabelecimento (a 00006 com o CAEPF) | ☐ Sim ☐ Não |
| 3.2 | Confira código, nome e inscrição de cada uma com o Alterdata | Batem com o Alterdata | ☐ Sim ☐ Não |

## 4. Colaboradores da folha (carga já feita)

Os **494 colaboradores da folha** (CLT e Aprendizes) foram carregados da planilha da Ivonilda com o CPF do seu relatório
de ativos, conferidos por amostra e aprovados. Os **PJ e Terceiros** ainda não entraram: falta o CPF deles (está na lista
"Aguardando").

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | No menu, abra **Colaboradores** | A lista, com **494** colaboradores no total (o número aparece embaixo da lista) | ☐ Sim ☐ Não |
| 4.2 | Escolha **5 pessoas** que você conhece e procure cada uma pelo nome ou pela matrícula (busca + Enter); clique em **Visualizar** | Os dados de cada uma — **CPF, empresa, matrícula, admissão, função, departamento, turno** — batem com o Alterdata | ☐ Sim ☐ Não |
| 4.3 | Em uma dessas pessoas, desça até **Histórico de alterações** | Aparece **"Carga inicial"**, com o nome do arquivo e quem conferiu e aprovou | ☐ Sim ☐ Não |
| 4.4 | Clique em **Filtros** e filtre por **Empresa** (ex.: 00005) | A lista mostra só os colaboradores daquela empresa. **Limpar filtros** volta à lista completa | ☐ Sim ☐ Não |
| 4.5 | *(Opcional)* Clique em **CSV** | Baixa um arquivo com o que está na tela. **O arquivo tem dados reais: guarde só no seu computador da empresa e apague depois de conferir** | ☐ Sim ☐ Não |
| 4.6 | Peça à Ivonilda para abrir **Aprovações** › **Pendências** | Os colaboradores aparecem **sem centro de custo**: os centros de custo do Vértice ainda não chegaram (lista "Aguardando"). É esperado | ☐ Sim ☐ Não |

**Cargos e salários:** a tabela de funções que você mandou já está carregada (142 cargos). As funções sem nível estão na
lista "Aguardando" (de quem: Ivonilda). Você não precisa fazer nada nessa parte.

## 5. Pedido de alteração e aprovação (sem mudar dado real)

O **RH pede** as alterações; **você aprova ou reprova** o que é do DP. Neste teste, **todo pedido é reprovado**: assim o
fluxo é testado e o dado real não muda.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | Peça à Ivonilda para abrir um colaborador, clicar em **Editar**, trocar o **turno** e salvar | Para ela: mensagem de que a alteração foi para aprovação. **Os dados só mudam depois de aprovados** | ☐ Sim ☐ Não |
| 5.2 | Você abre **Aprovações** › **Para eu decidir** e abre o pedido | O que muda (de → para) e quem pediu | ☐ Sim ☐ Não |
| 5.3 | Clique em **Reprovar** e escreva o motivo (ex.: "teste do fluxo — dado real não muda") | O pedido fica reprovado | ☐ Sim ☐ Não |
| 5.4 | Abra o colaborador de novo | O turno **continua o mesmo** de antes | ☐ Sim ☐ Não |
| 5.5 | Peça à Ivonilda para abrir **Aprovações** › **Minhas solicitações** | Ela vê o pedido reprovado, com o motivo que você escreveu | ☐ Sim ☐ Não |
| 5.6 | Abra **Visualizar** num colaborador | Não aparecem os botões **Editar** nem **Novo colaborador** para você (quem cadastra e altera é o RH). Aparece **Desligar** — **não clique** neste teste | ☐ Sim ☐ Não |

## 6. Checagem do eSocial com os 2 .zip de agosto (dados reais)

É o **primeiro envio de arquivos reais do eSocial** ao sistema, e quem faz é você. A checagem **só lê e compara**: não
altera o cadastro. O sistema guarda só o resultado (as contagens e as diferenças por matrícula), não os XML; o resultado
só aparece para quem fez a checagem.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 | No menu, abra **Checagem eSocial**. Em **Origem dos arquivos**, marque **"XML baixados do portal do eSocial (dados reais: exige o registro LGPD completo)"** | A opção fica marcada. Se, ao enviar, aparecer "Dados reais só com o registro LGPD completo", **pare e avise o Bruno** | ☐ Sim ☐ Não |
| 6.2 | Clique para escolher os arquivos e selecione **os 2 .zip de uma vez** (segure **Ctrl** e clique nos dois). Clique em **Checar**. **Não feche a aba durante o envio** | A barra de progresso com "Enviando… N%" e, depois, "Enviado. Comparando com o cadastro…". Os dois juntos têm cerca de 39 MB: na rede da empresa, leva poucos segundos | ☐ Sim ☐ Não |
| 6.3 | Confira o resumo no alto do resultado | **Arquivos:** os nomes dos 2 .zip ligados por "+". **Competência dos S-1200:** esperado **08/2026** — se aparecer outra, anote (pergunta P-147). **Arquivos enviados:** 9.900; desses, **1.021 comparados** (28 S-2200, 43 S-2299 e 950 S-1200) e os demais em **ignorados, por tipo** (S-5002, S-3000, S-5001, S-5003, S-1210, S-2206 e outros) | ☐ Sim ☐ Não |
| 6.4 | Confira as **diferenças** com o Alterdata, pela matrícula | Fazem sentido? Anote quantas apareceram e de que tipo (sem CPF). **Atenção:** o aviso **"S-2299 para colaborador ativo"** quer dizer que alguém desligado em agosto está ativo no cadastro — confira essas matrículas com cuidado | ☐ Sim ☐ Não |
| 6.5 | Confira os **avisos** | Esperados: (a) **"Colaborador não encontrado no cadastro"** para quem saiu antes da carga de 28/10 (a carga trouxe só os ativos) e para o funcionário da 00006 (lista "Aguardando"); (b) um aviso por S-1200 de que **a comparação de salário ainda não é feita** (a lista é longa, cerca de 950). Uma **transferência entre matriz e filial** pode aparecer como desligamento num código e admissão no outro: anote as matrículas (o sistema ainda não reconhece transferência — pergunta P-140 para você) | ☐ Sim ☐ Não |
| 6.6 | Se o sistema **recusar** o envio | A mensagem diz o limite e o valor encontrado (ex.: "O envio tem … arquivos; limite …"). Anote a mensagem (não tem dado pessoal) e avise o Bruno | ☐ Sim ☐ Não |

## 7. Telas que ainda dependem de algo

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 7.1 | Abra **Centros de custo**, **Organograma** e **Gestores de centro de custo** | Cada tela mostra o aviso **"Aguardando: Centros de custo do Vértice"** em vez de uma lista vazia sem explicação | ☐ Sim ☐ Não |

## 8. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 07/11** (três dias úteis depois do teste). **Não coloque CPF nem
salário nas anotações**: use a matrícula.

| Passo (ex.: 6.4) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.

---

*Para a equipe (não vai para a Meire): antes do teste, o admin.qa cadastra o CAEPF da 00006 e a pendência "Aguardando
dados do funcionário da 00006 (Ivonilda/Meire)" e retira a do aprendiz (diretoria.qa aprova); cópia de segurança
(`copia-agora`) antes e depois do teste; ninguém envia os .zip reais ao 8443 antes da Meire. Se o CAEPF não entrar a
tempo, o passo 3.1 volta a "5 empresas + Aguardando CAEPF da 00006".*
