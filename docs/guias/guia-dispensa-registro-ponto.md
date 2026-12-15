# Guia — Dispensa de registro de ponto (RH e DP)

*Versão de 15/12/2026. Conferido com a tela da ficha do colaborador (`src/web/js/pages/collaborator.js`) e com a rota do
servidor (`POST /api/colaboradores/:id/dispensa-ponto`, caso de uso `setTimeClockExemption`).*

> **Atenção: ainda não marque ninguém de verdade.** A lista de quem é dispensado de registro de ponto espera a resposta da
> **Maria Clara** (pedida em 10/12): os 15 vínculos da empresa 00002 que não aparecem no AEJ de 16 a 30/11 (cargo de
> confiança?) e os 8 ativos da VS Agropecuária. Até a resposta, use só colaborador fictício, no ambiente de teste.
>
> **Onde está (15/12):** na `develop` desde o merge da Onda 3 (PR #3, `c77137f`; commit da dispensa `211404c`, migração
> `20261211090000_time_clock_exemption`). **Ainda não está no CT101:** chega à homologação com a 1.3.0.

## 1. O que é

"Dispensado de registro de ponto" é um campo **Sim/Não** da ficha do colaborador. Todos começam com **Não**. Quem está
dispensado não bate ponto e, por isso, o PeopleFlow não aponta falta nem "sem marcação" para essa pessoa.

## 2. Quem pode

- Quem tem a permissão **"Dispensa de registro de ponto × editar"**. Hoje: os grupos **RH** e **DP**. Na homologação, a
  permissão é dada pela tela **Segurança › Grupos de usuários**, com aprovação.
- A dispensa **não** muda pelo botão **Editar** da ficha nem pela carga de colaboradores: só pelo botão próprio, descrito abaixo.
- Colaborador **desligado** não pode ser marcado nem desmarcado.

## 3. Como marcar (passo a passo)

| # | O que fazer | O que aparece |
|---|---|---|
| 1 | No menu, abra **Pessoas › Colaboradores**, procure a pessoa pelo nome ou pela matrícula (busca + Enter) e clique em **Visualizar** | A ficha, com a linha **Dispensado de registro de ponto: Não** e, embaixo, o botão **Dispensar de registro de ponto** |
| 2 | Clique em **Dispensar de registro de ponto** | Uma janela pergunta "Dispensar de registro de ponto: *nome* (matrícula *…*)?" e explica: "Dispensado não gera falta nem "sem marcação"; no painel e nos relatórios aparece como "Dispensado"." Mostra também a regra: **o DP aprova (quem pediu não aprova)** |
| 3 | Clique em **Enviar** (ou em **Cancelar**, para desistir) | "Pedido enviado para aprovação. O cadastro só muda depois de aprovado." |
| 4 | Enquanto o pedido espera | A ficha avisa "Alteração esperando aprovação. Este cadastro só aceita outra alteração depois da decisão." com o link **Ver o pedido**. O botão da dispensa some até a decisão |

## 4. Quem aprova

- O pedido vai para a **Central de aprovações**, na etapa do **DP** (mesmo processo dos demais dados do colaborador).
- O DP abre **Aprovações › Para eu decidir**, abre o pedido, confere **"Dispensado de registro de ponto: Não → Sim"** e clica
  em **Aprovar** ou **Reprovar** (com o motivo).
- **Quem pediu não aprova o próprio pedido.** Se quem pediu é do DP, outra pessoa do DP aprova.
- Quem pediu acompanha em **Aprovações › Minhas solicitações**.

*[ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (AL-10 a): o DP aprova, como os demais dados do colaborador. O pedido original dizia só
"editável por RH e DP"; a confirmação está em aberto.*

## 5. Como desmarcar

Mesmo caminho: na ficha de quem está com **Sim**, o botão passa a se chamar **Tirar a dispensa de registro de ponto**. A
janela avisa: "Sem a dispensa, as faltas e o "sem marcação" voltam a ser apontados." Clique em **Enviar**; o DP aprova.

## 6. O que muda depois da aprovação

| Onde | O que aparece |
|---|---|
| Ficha do colaborador | **Dispensado de registro de ponto: Sim** |
| **Pessoas › Ponto e ocorrências › Linha do tempo** | O aviso "Dispensado de registro de ponto: não gera falta nem "sem marcação"." Nenhuma **Falta**. *[ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (AL-10 b):* nenhum **Atraso** também. **Marcações ímpares** continua aparecendo, se houver marcação |
| **Departamento Pessoal › VA, refeição e VT × presença** | Coluna **Registro de ponto** = **Dispensado** |
| **Presença › Presença × ponto** | **Dispensado** em todos os dias da pessoa (nunca "Passagem sem marcação"); *[ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (AL-10 c)* mesmo quando há marcação e passagem |

## 7. Onde ver o histórico

- Na ficha do colaborador, seção **Histórico de alterações**: "Dispensado de registro de ponto: Não → Sim" (ou "Sim → Não"),
  quem pediu, quem aprovou e quando. A seção aparece para quem tem a permissão de ver a auditoria (hoje: Administrador e DP).
- Em **Aprovações › Minhas solicitações** (quem pediu) e no próprio pedido da Central (**Ver o pedido**).

## 8. Dúvidas em aberto

| # | Dúvida | Com quem |
|---|---|---|
| 1 | Quem é dispensado: os 15 da 00002 fora do AEJ são cargo de confiança? E os 8 da VS Agropecuária? | Maria Clara (desde 10/12) |
| 2 | Quem aprova a dispensa: o DP (como está) ou outro? | AL-10 (a) |
| 3 | Dispensado também não tem atraso apontado (como está)? | AL-10 (b) |
| 4 | No painel presença × ponto, todo dia do dispensado aparece "Dispensado", mesmo com marcação (como está)? | AL-10 (c) |
