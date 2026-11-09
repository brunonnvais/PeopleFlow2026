# Roteiro de teste do PeopleFlow — Gestores, Diretoria e Tadeu (com a parte de centros de custo da Ivonilda) — 09/11/2026 — dados reais — plano B

**Plano B:** as seções **2 (Centros de custo)**, **3 (Gestor por centro de custo)**, **4 (Organograma)** e
**5 (Primeira aprovação real)** e os passos **6.1 e 6.2** passam para **11/11**. Aguardando a chave da API do Vértice.
Em 09/11, faça só a seção **1** e o passo **6.3**: hoje não há nenhuma aprovação.

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 7).

Os passos marcados com **[C1]**, **[C2]**… são **pontos de cuidado**: os dados são reais, então siga exatamente o que está
escrito. Diferente dos testes do DP e do RH, aqui há **aprovações de verdade** (seções 3, 5 e 6): só as combinadas antes.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | https://10.100.2.52:8443 — abra no Google Chrome ou no Microsoft Edge, num computador da empresa **ligado à rede por cabo**. Fora da rede da empresa (e no celular) o endereço não abre |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Menu** | O menu fica à esquerda, em grupos (Pessoas, Estrutura, Aprovações…): clique no grupo para abrir as telas dele. O botão ☰, no alto à esquerda, esconde ou mostra o menu. Se não achar uma tela, use o campo Pesquisar no menu |
| **Aviso do navegador** | Na primeira vez aparece o aviso 'Sua conexão não é particular'. Só neste endereço, clique em Avançado e depois em Continuar para 10.100.2.52. Em qualquer outro site, não faça isso. |
| **Seu acesso** | O **Bruno** envia para você, pelo e-mail da empresa, o link de acesso e a senha provisória. A senha provisória vale **24 horas** e o sistema obriga a trocá-la no primeiro acesso: faça o primeiro acesso no mesmo dia. Se passar do prazo, avise o Bruno: o administrador do sistema reenvia o acesso |
| **Dados do teste** | **Os dados são reais**: empresas, funções, os 494 colaboradores da folha e os **centros de custo do Vértice** |
| **Quem participa** | **Gestor da área piloto** (a definir pela Ivonilda), **Antonio Augusto** (Diretoria), **Antonio Tadeu** (gestor de área e administrador do sistema) e **Ivonilda** (RH, seções 2, 3 e 5). O **Bruno** acompanha e faz o papel de "outra pessoa do RH" quando precisar |
| **Cuidado com os dados** | Não altere nada fora do que o roteiro manda. Não mande prints nem arquivos com CPF ou salário por chat ou WhatsApp — só pelo e-mail da empresa, para o Bruno |
| **Tempo previsto** | Em 09/11, cerca de 20 minutos (o restante em 11/11) |

**Antes do teste (equipe):** os centros de custo do Vértice carregados no 8443. Sem eles, as seções 2 a 5 mostram o aviso
"Aguardando: Centros de custo do Vértice" e ficam para outra data.

## 1. Entrar no sistema (cada participante)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link do e-mail do Bruno e entre com o seu e-mail e a senha provisória que veio no e-mail | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (de 12 a 200 caracteres, com letra maiúscula, letra minúscula, número e caractere especial, sem a parte do seu e-mail antes do "@") | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |
| 1.3 | Confira o seu nome no alto à direita e o menu | Cada um vê só as telas do seu papel (ex.: o gestor não vê **Usuários** nem **Grupos de usuários**) | ☐ Sim ☐ Não |

## 2. Centros de custo (Ivonilda) — passa para 11/11

*Aguardando a chave da API do Vértice.*

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Estrutura › Centros de custo** | A lista dos centros de custo do Vértice (só leitura: o Vértice é o dono), com o total embaixo | ☐ Sim ☐ Não |
| 2.2 | Procure **5 centros de custo** que você conhece, entre eles o **CC da área piloto (a definir)** | Código, nome, empresa, filial e situação batem com o Vértice | ☐ Sim ☐ Não |
| 2.3 | Filtre por **situação** (Inativo) | Só os inativos. **Limpar filtros** volta à lista completa | ☐ Sim ☐ Não |
| 2.4 | Abra **Aprovações** › **Pendências** | Os colaboradores cujo centro de custo da folha ainda não tem correspondência no Vértice (se houver). Anote quantos | ☐ Sim ☐ Não |

## 3. Gestor por centro de custo (Ivonilda pede; outra pessoa do RH aprova) — passa para 11/11

*Aguardando a chave da API do Vértice.*

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 [C1] | Ivonilda: abra **Estrutura › Gestores de centro de custo**, escolha o **CC da área piloto (a definir)**, informe o **gestor da área piloto (a definir pela Ivonilda)** e envie | Mensagem de que foi para aprovação. **Só este centro de custo** neste teste | ☐ Sim ☐ Não |
| 3.2 [C2] | O Bruno (outra pessoa do RH) **aprova** o pedido | O CC da área piloto passa a mostrar o gestor | ☐ Sim ☐ Não |
| 3.3 | Gestor da área piloto: abra **Pessoas › Colaboradores** | Só os colaboradores do CC da área piloto (a equipe dele) | ☐ Sim ☐ Não |

## 4. Organograma (Antonio Augusto e Tadeu) — passa para 11/11

*Aguardando a chave da API do Vértice.*

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Antonio Augusto: abra **Estrutura › Organograma** | O quadro em cascata, com os centros de custo e os gestores (o CC da área piloto com o gestor do passo 3) | ☐ Sim ☐ Não |
| 4.2 | Antonio Augusto: clique no CC da área piloto | As pessoas do centro de custo, com função e nível | ☐ Sim ☐ Não |
| 4.3 | Tadeu: abra **Estrutura › Organograma** | O quadro completo (gestor de área vê todos os centros de custo) | ☐ Sim ☐ Não |
| 4.4 | Tadeu: confira 3 centros de custo que você conhece | A hierarquia e os gestores fazem sentido (os sem gestor aparecem como tal) | ☐ Sim ☐ Não |

## 5. Primeira aprovação real, de ponta a ponta (Ivonilda pede; o gestor da área piloto aprova) — passa para 11/11

*Aguardando a chave da API do Vértice.*

Uma alteração **verdadeira** num colaborador do CC da área piloto: um dado que **já está certo no Alterdata e errado no PeopleFlow**
(turno ou função). A Ivonilda traz o caso no teste de 06/11, conferido com a Meire.

**Colaborador e campo:** definido em 06/11 — matrícula: \_\_\_\_\_\_ · campo: ☐ turno ☐ função · de: \_\_\_\_\_\_ para: \_\_\_\_\_\_

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.0 [C7] | Antes de pedir: confira que o caso é o combinado em 06/11 e que o Alterdata mostra o valor novo | O valor do Alterdata é o "para" acima. Se não for, **pare**: o passo vira pedido e reprovação | ☐ Sim ☐ Não |
| 5.1 [C3] | Ivonilda: abra o colaborador combinado, clique em **Editar**, troque **só o campo combinado** e salve | Mensagem de que foi para aprovação. O dado ainda não mudou | ☐ Sim ☐ Não |
| 5.2 | Quem decide abre **Aprovações** › **Para eu decidir**: se o campo é a **função**, o **gestor da área piloto**; se é o **turno**, o **DP**. Se a regra mandar o pedido à Diretoria, quem decide é o **Antonio Augusto** | O pedido, com o que muda (de → para), quem pediu e o prazo | ☐ Sim ☐ Não |
| 5.3 [C4] | Quem decide **aprova** (ou reprova, se não reconhecer a correção) | O pedido sai da lista | ☐ Sim ☐ Não |
| 5.4 | Ivonilda: abra **Aprovações** › **Minhas solicitações** e depois o colaborador | O pedido aprovado e o dado novo no cadastro; no **Histórico de alterações**, quem pediu, quem aprovou e quando | ☐ Sim ☐ Não |

## 6. Aprovação pela Diretoria (Tadeu pede; Antonio Augusto aprova) — 6.1 e 6.2 passam para 11/11

*6.1 e 6.2: aguardando a chave da API do Vértice (o 6.2 aprova o pedido do 6.1). Em 09/11, só o 6.3.*

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 [C5] | **11/11.** Tadeu: em **Cadastros do RH** › **Aguardando**, marque como **Resolvido** o item "Centros de custo do Vértice" e envie | Mensagem de que foi para aprovação | ☐ Sim ☐ Não |
| 6.2 [C6] | **11/11.** Antonio Augusto: abra **Aprovações** › **Para eu decidir** e **aprove** | O aviso "Aguardando: Centros de custo do Vértice" some das telas e da Situação do projeto | ☐ Sim ☐ Não |
| 6.3 | Antonio Augusto: abra **Pessoas › Colaboradores** | A lista com o CPF mascarado e sem o botão **Editar** | ☐ Sim ☐ Não |

## 7. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 10/11, às 12h** (a correção e o reteste são em 10 e 11/11). **Não
coloque CPF nem salário nas anotações**: use a matrícula.

| Passo (ex.: 5.3) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.

---

*Para a equipe (não vai para os participantes): cópia de segurança (`copia-agora`) antes e depois do teste. Pré-requisitos:
carga do Vértice no 8443 (plano do item 6); usuários criados pelo Bruno pela tela, com aprovação, até 06/11 — Antonio
Augusto (averucci@serbom.com.br, DIRETORIA) e o gestor da área piloto (a definir pela Ivonilda, GESTOR; AF-2) — com o
acesso reenviado no dia;
o Tadeu de volta a ADMIN + GESTOR_AREA antes de 09/11 (pela tela, com aprovação; a Diretoria do teste é o Antonio
Augusto); a correção real da seção 5 trazida pela Ivonilda em 06/11, conferida com a Meire. Pontos de cuidado: [C1] só o
CC da área piloto; [C2] aprovação real do gestor do CC da área piloto pelo Bruno (rh.qa); [C3] um campo, a correção combinada; [C4] aprovação real só
se quem decide reconhecer a correção (função → gestor da área piloto; turno → DP; Diretoria → Antonio Augusto); [C5] só o item do Vértice, e só depois da carga; [C6]
aprovação real da Diretoria; [C7] só dado que já está certo no Alterdata e errado no PeopleFlow (turno ou função), definido
em 06/11 e conferido com a Meire. O que for apontado vira reteste depois do aceite (T-04).*
