# Roteiro de teste do PeopleFlow — Gestores, Diretoria e Tadeu (com a parte de centros de custo da Ivonilda) — 09/11/2026 — dados reais

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 7).

Os passos marcados com **[C1]**, **[C2]**… são **pontos de cuidado**: os dados são reais, então siga exatamente o que está
escrito. Diferente dos testes do DP e do RH, aqui há **aprovações de verdade** (seções 3, 5 e 6): só as combinadas antes.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | https://ntang-07000078.serbom.com.br:8443 — abra no Google Chrome ou no Microsoft Edge, num computador da empresa **ligado à rede por cabo**. Fora da rede da empresa (e no celular) o endereço não abre |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Seu acesso** | O **Bruno** encaminha para você, pelo e-mail da empresa, **só o link de acesso**. A **senha provisória ele entrega pessoalmente** |
| **Dados do teste** | **Os dados são reais**: empresas, funções, os 494 colaboradores da folha e os **centros de custo do Vértice** |
| **Quem participa** | **Douglas Midena** (gestor do centro de custo 0215 CONDO MOBILIDADE), **Antonio Augusto** (Diretoria), **Antonio Tadeu** (gestor de área e administrador do sistema) e **Ivonilda** (RH, seções 2 e 3). O **Bruno** acompanha e faz o papel de "outra pessoa do RH" quando precisar |
| **Cuidado com os dados** | Não altere nada fora do que o roteiro manda. Não mande prints nem arquivos com CPF ou salário por chat ou WhatsApp — só pelo e-mail da empresa, para o Bruno |
| **Tempo previsto** | Cerca de 1h30 |

**Antes do teste (equipe):** os centros de custo do Vértice carregados no 8443. Sem eles, as seções 2 a 5 mostram o aviso
"Aguardando: Centros de custo do Vértice" e ficam para outra data.

## 1. Entrar no sistema (cada participante)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link que o Bruno encaminhou e entre com o seu e-mail e a senha provisória que ele entregou pessoalmente | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (de 12 a 200 caracteres, com letra maiúscula, letra minúscula, número e caractere especial, sem a parte do seu e-mail antes do "@") | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |
| 1.3 | Confira o seu nome no alto à direita e o menu | Cada um vê só as telas do seu papel (ex.: o Douglas não vê **Usuários** nem **Grupos de usuários**) | ☐ Sim ☐ Não |

## 2. Centros de custo (Ivonilda)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Centros de custo** | A lista dos centros de custo do Vértice (só leitura: o Vértice é o dono), com o total embaixo | ☐ Sim ☐ Não |
| 2.2 | Procure **5 centros de custo** que você conhece (ex.: 0215) | Código, nome, empresa, filial e situação batem com o Vértice | ☐ Sim ☐ Não |
| 2.3 | Filtre por **situação** (Inativo) | Só os inativos. **Limpar filtros** volta à lista completa | ☐ Sim ☐ Não |
| 2.4 | Abra **Aprovações** › **Pendências** | Os colaboradores cujo centro de custo da folha ainda não tem correspondência no Vértice (se houver). Anote quantos | ☐ Sim ☐ Não |

## 3. Gestor por centro de custo (Ivonilda pede; outra pessoa do RH aprova)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 [C1] | Ivonilda: abra **Gestores de centro de custo**, escolha o **0215 CONDO MOBILIDADE**, informe o **Douglas Midena** como gestor e envie | Mensagem de que foi para aprovação. **Só este centro de custo** neste teste | ☐ Sim ☐ Não |
| 3.2 [C2] | O Bruno (outra pessoa do RH) **aprova** o pedido | O 0215 passa a mostrar o Douglas como gestor | ☐ Sim ☐ Não |
| 3.3 | Douglas: abra **Colaboradores** | Só os colaboradores do 0215 (a equipe dele) | ☐ Sim ☐ Não |

## 4. Organograma (Douglas e Tadeu)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | Douglas: abra **Organograma** | O quadro em cascata, com o 0215 e o nome dele como gestor | ☐ Sim ☐ Não |
| 4.2 | Douglas: clique no 0215 | As pessoas do centro de custo, com função e nível | ☐ Sim ☐ Não |
| 4.3 | Tadeu: abra **Organograma** | O quadro completo (gestor de área vê todos os centros de custo) | ☐ Sim ☐ Não |
| 4.4 | Tadeu: confira 3 centros de custo que você conhece | A hierarquia e os gestores fazem sentido (os sem gestor aparecem como tal) | ☐ Sim ☐ Não |

## 5. Primeira aprovação real, de ponta a ponta (Ivonilda pede; Douglas aprova)

Uma alteração **verdadeira**, combinada antes com a Ivonilda e o Douglas, num colaborador do 0215 (ex.: uma função ou um
nível que está errado na folha). Se não houver nenhuma correção real a fazer, este passo é feito como nos testes
anteriores: pedido e **reprovado**.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 [C3] | Ivonilda: abra o colaborador combinado, clique em **Editar**, troque **só a função (ou o nível)** combinada e salve | Mensagem de que foi para aprovação. O dado ainda não mudou | ☐ Sim ☐ Não |
| 5.2 | Douglas: abra **Aprovações** › **Para eu decidir** | O pedido, com o que muda (de → para), quem pediu e o prazo | ☐ Sim ☐ Não |
| 5.3 [C4] | Douglas: **aprove** (ou reprove, se não reconhecer a correção) | O pedido sai da lista dele | ☐ Sim ☐ Não |
| 5.4 | Ivonilda: abra **Aprovações** › **Minhas solicitações** e depois o colaborador | O pedido aprovado e o dado novo no cadastro; no **Histórico de alterações**, quem pediu, quem aprovou e quando | ☐ Sim ☐ Não |

## 6. Aprovação pela Diretoria (Tadeu pede; Antonio Augusto aprova)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 6.1 [C5] | Tadeu: em **Cadastros do RH** › **Aguardando**, marque como **Resolvido** o item "Centros de custo do Vértice" e envie | Mensagem de que foi para aprovação | ☐ Sim ☐ Não |
| 6.2 [C6] | Antonio Augusto: abra **Aprovações** › **Para eu decidir** e **aprove** | O aviso "Aguardando: Centros de custo do Vértice" some das telas e da Situação do projeto | ☐ Sim ☐ Não |
| 6.3 | Antonio Augusto: abra **Colaboradores** | A lista com o CPF mascarado e sem o botão **Editar** | ☐ Sim ☐ Não |

## 7. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 11/11**, para entrar no aceite de 12/11. **Não coloque CPF nem salário
nas anotações**: use a matrícula.

| Passo (ex.: 5.3) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.

---

*Para a equipe (não vai para os participantes): cópia de segurança (`copia-agora`) antes e depois do teste. Pré-requisitos:
carga do Vértice no 8443 (plano do item 6); usuários do Douglas (GESTOR) e do Antonio Augusto (DIRETORIA) criados e com o
acesso reenviado no dia; a correção real da seção 5 combinada antes com a Ivonilda e o Douglas (sem ela, pedido e
reprovação). Pontos de cuidado: [C1] só o 0215; [C2] aprovação real do gestor do 0215 pelo Bruno (rh.qa); [C3] um campo, a
correção combinada; [C4] aprovação real só se o Douglas reconhecer a correção; [C5] só o item do Vértice, e só depois da carga;
[C6] aprovação real da Diretoria. O que for apontado vira reteste depois do aceite (T-04).*
