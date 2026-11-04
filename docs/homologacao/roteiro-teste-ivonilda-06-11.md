# Roteiro de teste do PeopleFlow — Ivonilda (Recursos Humanos) — 06/11/2026 — dados reais

Este roteiro mostra, passo a passo, o que testar no PeopleFlow. Em cada passo há três partes:

- **O que fazer:** a ação, na ordem.
- **O que deve aparecer:** o resultado esperado.
- **Deu certo?:** marque **Sim** ou **Não**. Se for **Não**, anote o que aconteceu no quadro do fim (seção 6).

Os passos marcados com **[C1]**, **[C2]**… são **pontos de cuidado**: os dados são reais, então siga exatamente o que está
escrito (as alterações são pedidas e reprovadas; nada é confirmado).

Não precisa fazer tudo de uma vez. Pode parar e continuar depois do ponto em que parou.

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | https://ntang-07000078.serbom.com.br:8443 — abra no Google Chrome ou no Microsoft Edge, num computador da empresa **ligado à rede por cabo**. Fora da rede da empresa (e no celular) o endereço não abre |
| **Faixa no topo** | Em todas as telas aparece a faixa "HOMOLOGAÇÃO — ambiente de teste". É o ambiente de teste, não o definitivo |
| **Menu** | Se não achar uma tela, use o campo Pesquisar no menu |
| **Aviso do navegador** | Na primeira vez aparece o aviso 'Sua conexão não é particular'. Só neste endereço, clique em Avançado e depois em Continuar para ntang-07000078.serbom.com.br. Em qualquer outro site, não faça isso. |
| **Seu acesso** | O **Bruno** encaminha para você, pelo e-mail da empresa, **só o link de acesso**. A **senha provisória ele entrega pessoalmente** (veja logo abaixo) |
| **Dados do teste** | **Os dados são reais**: as empresas do grupo, a tabela de funções e os **494 colaboradores da folha**. Por isso, o que aparece no sistema deve bater com o Alterdata. O que ainda falta aparece num aviso **"Aguardando"** no alto da tela, dizendo o que falta, de quem e de onde |
| **Cuidado com os dados** | Como os dados são reais, **não altere ninguém de verdade** neste teste: as alterações deste roteiro são **pedidas e depois reprovadas** (o dado não muda). **Não cadastre colaborador novo.** Não mande prints nem arquivos com CPF ou salário por chat ou WhatsApp — só pelo e-mail da empresa, para o Bruno |
| **Quem mais participa** | **Você pede** as alterações. Quem decide: o **DP** para os dados do colaborador e **outra pessoa do RH** para os cargos — nos dois casos, o Bruno, com usuários de teste. Combine o horário com o Bruno |
| **Fica para 09/11** | **Centros de custo, organograma e gestores de centro de custo**: vão para o teste de 09/11 |
| **Tempo previsto** | Cerca de 1h15 |

### O acesso e o e-mail do PeopleFlow

Neste teste, os e-mails do PeopleFlow (acesso e "Esqueci a senha") **não vão direto para a sua caixa**: caem numa caixa
de teste, e o **Bruno repassa para você pelo e-mail da empresa**. Nos passos 1.1 e 1.4, avise o Bruno e aguarde.

- **Acesso (passo 1.1):** o Bruno encaminha **só o link**, só para você. A **senha provisória** ele entrega
  **pessoalmente**: senha nunca vai por e-mail nem por chat.
- **Esqueci a senha (passo 1.4):** o Bruno encaminha o link do e-mail só para você.
- A senha provisória vale por 24 horas. Se passar do prazo, avise o Bruno: o administrador do sistema reenvia o acesso.
- No primeiro acesso, o sistema obriga a trocar a senha provisória por uma senha sua.

## 1. Entrar no sistema

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 1.1 | Abra o link que o Bruno encaminhou e entre com o seu e-mail e a senha provisória que ele entregou pessoalmente | O sistema pede uma senha nova | ☐ Sim ☐ Não |
| 1.2 | Crie a senha nova (o sistema mostra as regras: de 12 a 200 caracteres, com letra maiúscula, letra minúscula, número e caractere especial, sem a parte do seu e-mail antes do "@") | A tela inicial abre, com o menu à esquerda | ☐ Sim ☐ Não |
| 1.3 | Saia (botão **Sair**, no alto à direita) e entre de novo com a senha nova | Entra normalmente | ☐ Sim ☐ Não |
| 1.4 | Na tela de entrada, clique em **Esqueci a senha** e informe o seu e-mail. Avise o Bruno | O Bruno encaminha o link para criar outra senha assim que ele chegar. **O link vale 30 minutos e só pode ser usado uma vez.** Use o link e crie a senha | ☐ Sim ☐ Não |

## 2. O que ainda falta no sistema (lista "Aguardando")

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 2.1 | No menu, abra **Sistema › Situação do projeto** | A lista **"Aguardando"**: o que falta, de quem, de onde e desde quando (ex.: centros de custo do Vértice; funções sem nível; dados do funcionário da 00006; CPF dos PJ e Terceiros) | ☐ Sim ☐ Não |
| 2.2 | Confira os itens que dependem de você (de quem: **Ivonilda**) | Estão certos? Se faltar algum ou se algum já foi resolvido, anote na seção 6 | ☐ Sim ☐ Não |
| 2.3 | Abra **Estrutura › Cargos e salários** | No alto da tela, o aviso **"Aguardando"** das funções sem nível, ligado a esta tela | ☐ Sim ☐ Não |

## 3. Cargos e funções

A tabela de funções que a Meire mandou do Alterdata já está carregada (**142 cargos**). Cada cargo aparece como
**Função – Nível** (o nível vem do nome da função, quando ele existe). Os cargos da carga estão com **"Sem departamento"**.

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 3.1 | No menu, abra **Estrutura › Cargos e salários** | A lista com **142** cargos no total (o número aparece embaixo da lista) | ☐ Sim ☐ Não |
| 3.2 | Procure **5 funções** que você conhece (busca + Enter) | O nome e o **código no Alterdata** batem; o nível (**Júnior, Pleno, Sênior** ou **Sem nível**) está certo | ☐ Sim ☐ Não |
| 3.3 | Clique em **Filtros** e filtre por **nível** (ex.: Sem nível) | A lista mostra só os cargos daquele nível. **Limpar filtros** volta à lista completa | ☐ Sim ☐ Não |
| 3.4 [C1] | Abra um cargo **Sem nível**, clique em **Editar**, escolha um nível e clique em **Enviar para aprovação**. **Não mexa no salário nem na média de mercado** | Mensagem de que o pedido foi para aprovação. O cargo **continua igual** até alguém decidir | ☐ Sim ☐ Não |
| 3.5 [C2] | Avise o Bruno: **outra pessoa do RH** abre o pedido e **reprova** (motivo: "teste do fluxo — dado real não muda") | Em **Aprovações** › **Minhas solicitações**, o pedido aparece reprovado, com o motivo | ☐ Sim ☐ Não |
| 3.6 | Abra o cargo de novo | O nível **continua "Sem nível"** | ☐ Sim ☐ Não |
| 3.7 | *(Opcional)* Clique em **CSV** | Baixa um arquivo com o que está na tela. Guarde só no seu computador da empresa e apague depois de conferir | ☐ Sim ☐ Não |

## 4. Colaboradores (visualizar e pedir alteração)

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 4.1 | No menu, abra **Pessoas › Colaboradores** | A lista, com **494** colaboradores no total | ☐ Sim ☐ Não |
| 4.2 | Escolha **5 pessoas** que você conhece e procure cada uma pelo nome ou pela matrícula; clique em **Visualizar** | Os dados de cada uma — **empresa, matrícula, admissão, função, departamento, turno** — batem com o Alterdata | ☐ Sim ☐ Não |
| 4.3 | Em uma dessas pessoas, desça até **Histórico de alterações** | Aparece **"Carga inicial"**, com o nome do arquivo e quem conferiu e aprovou | ☐ Sim ☐ Não |
| 4.4 | Clique em **Filtros** e filtre por **Empresa** (ex.: 00005) | A lista mostra só os colaboradores daquela empresa. **Limpar filtros** volta à lista completa | ☐ Sim ☐ Não |
| 4.5 [C3] | Abra um colaborador, clique em **Editar**, troque **só o turno** e salve | Mensagem de que a alteração foi para aprovação. **Os dados só mudam depois de aprovados** | ☐ Sim ☐ Não |
| 4.6 [C4] | Em **outro** colaborador, clique em **Editar**, troque **só a função** e salve | Mensagem de que foi para aprovação. Como os centros de custo ainda não chegaram (lista "Aguardando"), o pedido vai para o **DP** no lugar do gestor | ☐ Sim ☐ Não |
| 4.7 [C5] | Clique em **Novo colaborador** e veja o formulário. **Não preencha e não envie:** saia pelo menu | O formulário abre. Nada é enviado | ☐ Sim ☐ Não |
| 4.8 | Abra **Visualizar** num colaborador | **Não** aparece o botão **Desligar** para você (quem pede o desligamento é o DP) | ☐ Sim ☐ Não |
| 4.9 [C6] | **Desligamento só até a tela.** Com o Bruno ao lado (usuário de teste do DP), ele abre um colaborador e clica em **Desligar**. Vocês leem a tela de confirmação e ele clica em **Cancelar**. **Ninguém confirma** | A tela pergunta "Desligar … (matrícula …)?", diz que a situação passaria a "Desligado" e que o gestor do centro de custo e o RH aprovam (sem gestor, só o RH). Depois de **Cancelar**, o colaborador **continua ativo** e nada aparece em Aprovações | ☐ Sim ☐ Não |

## 5. Aprovações

| # | O que fazer | O que deve aparecer | Deu certo? |
|---|---|---|---|
| 5.1 | Abra **Aprovações** › **Minhas solicitações** | Os pedidos dos passos 3.4, 4.5 e 4.6, cada um com **quem decide** (DP ou RH) e a situação | ☐ Sim ☐ Não |
| 5.2 [C7] | Avise o Bruno: o **DP** reprova os pedidos 4.5 e 4.6 (motivo: "teste do fluxo — dado real não muda") | Os dois aparecem reprovados, com o motivo | ☐ Sim ☐ Não |
| 5.3 | Abra os dois colaboradores de novo | O turno e a função **continuam os mesmos** de antes | ☐ Sim ☐ Não |
| 5.4 [C8] | Abra **Aprovações** › **Para eu decidir** | Só aparece o que é do RH decidir. Se aparecer algo, **não decida**: anote na seção 6 e avise o Bruno | ☐ Sim ☐ Não |

## 6. Onde anotar o que der errado

Anote aqui cada passo que não deu certo, ou qualquer coisa estranha, mesmo que pareça pequena. Mande este documento
preenchido para o Bruno pelo e-mail da empresa **até 09/11 (segunda-feira)**. **Não coloque CPF nem salário nas
anotações**: use a matrícula.

| Passo (ex.: 4.6) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |
| | | | | |
| | | | | |

**Se travar e não conseguir continuar:** anote o passo e o horário e fale com o Bruno. Não precisa refazer do começo.

---

*Para a equipe (não vai para a Ivonilda): cópia de segurança (`copia-agora`) antes e depois do teste. Quem decide no dia:
DP = o Bruno, pelo dp.qa (também abre a tela de Desligar no [C6] e clica em Cancelar); "outra pessoa do RH" = o Bruno,
pelo rh.qa (D51: quem pediu não decide). A aprovação pela Diretoria fica para o roteiro de 09/11. Todo pedido é reprovado; ninguém aprova. Pontos de cuidado: [C1] só o nível do cargo, sem salário nem média de mercado; [C2] o pedido do cargo é reprovado por outra
pessoa do RH; [C3] só o turno; [C4] só a função, em outro colaborador (um campo por pedido); [C7] o DP reprova os dois;
[C5] o formulário de colaborador novo é só aberto, sem enviar; [C6] o desligamento vai só até a tela, e quem abre é o
DP (o RH não tem o botão); ninguém confirma; [C8] a Ivonilda não decide nada neste teste. Centros de custo, organograma e
gestores ficam para 09/11.*
