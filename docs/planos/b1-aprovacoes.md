# b1 — Dupla checagem com fila de aprovação (37, D10, D51; v2.4 6.9)

Plano curto. Item 3 da entrega 1.0 com dados reais. Base: main em `afa5854` (b6 aprovado).

## O que entra
- **Toda gravação vira pedido de aprovação** (A1 [DEF]): o portão D10 deixa de aplicar direto e grava o pedido na
  fila; o dado só muda quando o pedido é aprovado. Vale para o cadastro de colaboradores (cadastrar, editar, desligar),
  os grupos (novo grupo, ativar/inativar, permissões), as pessoas de cada grupo e o registro de gestores de centro de
  custo. A resposta da API é **202** ("enviado para aprovação"); nada muda no cadastro até aprovar.
- **Quem gerou não aprova** (D51), verificado no servidor (a tela não mostra o botão, e a API recusa com 403).
- **Quem aprova** (A2 [DEF], A3 [PROPOSTA] adotada como provisória):
  - **Gestão** (desligamento, cargo e centro de custo): o **gestor do centro de custo** do colaborador. Sem gestor
    atribuído, ou quando o gestor é quem gerou, vai para o **RH**.
  - **O resto** (dados cadastrais e pessoais): o **RH** (quem tem "Aprovações (RH) × aprovar").
  - Pedido que mistura gestão e resto, e o **cadastro novo**, precisam das **duas** aprovações (P-91).
  - **Acesso sensível** (S5, S9): trocar pessoas de um grupo com "Salário × ver", incluir ou tirar alguém do grupo
    **Gestor de área** e dar "Salário × ver" a um grupo vão para quem tem "Aprovações de acesso sensível × aprovar"
    (P-93). As demais mudanças de grupos e do registro de gestores vão para o RH (P-94).
- **Aprovar aplica a alteração** pelo mesmo caso de uso (as mesmas validações, de novo) e a trilha registra **quem
  gerou e quem aprovou** (e o número do pedido). **Reprovar exige motivo** e não muda nada.
- **Uma alteração pendente por registro** (P-92, sugestão do Bruno): a segunda é bloqueada (409) até decidir a primeira.
  Para cadastro novo, o bloqueio é pela chave CPF + empresa.
- **Tela "Aprovações"** (menu para todos os usuários): "Para eu decidir" e "Minhas solicitações", em grid (F38), com o
  detalhe de cada pedido (antes → depois; CPF mascarado para quem não tem "CPF × ver"). Desenhada para virar a Central
  (32) na 1.1: o pedido já guarda tipo, etapas, aprovador e resultado, como um item da Central.
- **Registro provisório de gestores de centro de custo** (P-89): centro de custo → usuário gestor, mantido pelo ADMIN,
  com as mudanças também na fila. É trocado pelo organograma (6.1, entrega 1.1).
- **Pessoas do grupo** no detalhe do grupo: incluir e tirar pessoas (usuários já existentes), pela fila. O cadastro de
  usuários (login, e-mail) continua no b5.

## Fora deste item
Procurador do gestor ausente (A5, funcionalidade 47); aviso por e-mail de pedido novo (entra com o envio de e-mail do b5);
aprovação da carga inicial (C7, b3/b4); Central única (32, 1.1).

## Decisões provisórias (registradas em `../decisoes-em-aberto.md`)
| ID | Decisão | Por quê |
|---|---|---|
| P-89 | Registro de gestores por centro de custo, mantido pelo ADMIN, até o organograma | A2 precisa do gestor do centro de custo; o organograma (6.1) é da 1.1 |
| P-90 | "Cargo" = campo "função" do cadastro, até o cadastro de cargos (02) | O cadastro da 1.0 não tem cargo separado |
| P-91 | Cadastro novo e pedido misto: gestor e RH aprovam; gestor do centro de custo de destino | A2 cita "cadastra, corrige ou desliga" e separa gestão do resto |
| P-92 | Uma pendência por registro; a segunda espera | Evita aprovar uma alteração sobre um dado que outra ainda vai mudar |
| P-93 | "Aprovações de acesso sensível" no seed da DIRETORIA | S9 propõe o AAV; a decisão é do Tadeu |
| P-94 | Demais mudanças de grupos, pessoas e gestores de centro de custo: o RH aprova | "O resto vai para o RH" (A2) |

## Testes
Unidade: pedido em vez de gravação, rota (gestão, RH, sem gestor, gestor = quem gerou, misto, acesso sensível),
quem gerou não aprova, aprovação aplica e audita com os dois, reprovação com motivo, bloqueio da segunda pendência,
reaplicação revalida. HTTP: 202, 403 para quem gerou, 409 na segunda pendência. Integração em MySQL: fila, aprovação
na mesma transação da gravação. E2E: dp gera, RH e gestor decidem, cadastro só muda depois.

## O que mudou na execução (15/10/2026)
- **O portão da fila vale em todos os ambientes** (`approval-queue-gate.js`); o portão que aplicava direto ficou só para
  os testes de unidade e o seed de desenvolvimento. `/api/usuarios/me` informa `{ cumprida: true, modo: 'fila-de-aprovacao' }`.
- **Aprovar reexecuta o caso de uso como quem gerou**, na mesma transação da decisão: se a reaplicação for recusada
  (ex.: quem gerou perdeu a permissão, ou a chave ficou ocupada), nada muda e o pedido continua pendente.
- **A trilha registra quem aprovou** (`approvedBy`) e o número do pedido (`approvalRef`); o histórico mostra
  "por dp.ficticio · aprovada por rh.ficticio". O próprio pedido também fica na trilha (envio e decisão).
- **Uma pendência por registro** garantida pelo banco (índice único em `pending_lock`), também sob corrida.
- **A matriz de um grupo é UM pedido** (um "de → para" com todas as permissões); aprovada, cada permissão vira um item
  da trilha, como antes. Dar ou tirar "Salário × ver" vai para acesso sensível.
- **Etapas iguais viram uma só**: cadastro novo sem gestor no centro de custo pede só o RH (as duas etapas caem no RH).
- **Telas**: menu "Aprovações" (todos) e "Gestores de centro de custo" (ADMIN e RH); aviso de pendência no detalhe do
  colaborador (sem "Editar"/"Desligar" até a decisão); "Pessoas no grupo" no detalhe do grupo.
- **Pedido do registro que só existe depois de aprovado** (cadastro novo, grupo novo): a tela abre o pedido; aprovado,
  o pedido leva ao registro ("Abrir o colaborador"/"Abrir o grupo").
