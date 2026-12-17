# Termo de aceite da Onda 2 do PeopleFlow — 27/01/2027

*Rascunho de 17/12/2026 para revisão do Bruno (mesmo formato do aceite da Onda 1, de 12/11); os itens "a confirmar em 26/01" dependem dos testes de 15, 18 e 20/01 e do
reteste de 26/01.*

**Escopo da Onda 2 (v2.4 §6 Grupo B, entrega 1.2):** F04 férias, folgas e afastamentos; F05 frequência e ponto (arquivo AEJ
da Portaria 671); F08 só o relatório de VA, refeição e VT × presença (estrutura, D41); calendário de ausências da equipe; e a
dispensa de registro de ponto. Homologada com **dados fictícios** pelo DP (Meire, 15/01), pelo RH (Ivonilda, 18/01) e pelos
gestores (20/01), com reteste em 26/01.

**O que foi entregue:**

| Área | O que está em uso |
|---|---|
| Cadastros do RH | Tipos de ausência (exige anexo, usa o saldo de férias, contagem em dias corridos ou úteis, primeira aprovação), motivos de justificativa do ponto e feriados; tudo com aprovação de outra pessoa do RH |
| Férias e ausências | Pedido com prévia dos dias contados, feriados e dias emendados como aviso, checagem de sobreposição e anexo PDF/JPG/PNG de até 10 MB (o nome do arquivo não é guardado); aprovação na Central (gestor ou RH, depois o DP; quem pede não aprova) |
| Saldos de férias | Carga por planilha com prévia e aprovação do DP; férias só com saldo; pedido na fila reserva o saldo |
| Calendário | Ausências aprovadas, pedidos na fila, feriados e dias emendados do mês, só da equipe de quem vê; cartões no celular |
| Ponto | Importação do AEJ com prévia (só totais, sem CPF inteiro), aprovação do DP e reimportação sem duplicar; ocorrências (falta pelo AEJ no dia seguinte, atraso com tolerância de 5 e 10 minutos, marcações ímpares) e linha do tempo por colaborador |
| Dispensa de registro de ponto | Marcação e retirada pela ficha do colaborador, por RH ou DP, com aprovação do DP e histórico; o dispensado não gera falta nem "sem marcação" (nenhuma pessoa real marcada) |
| VA, refeição e VT × presença | Estrutura do relatório por colaborador e mês (dias com marcação, de trabalho, faltas, ausências, feriados, emendas, sem arquivo e registro de ponto), com CSV; as colunas dos benefícios esperam a regra D5 |
| Acesso e LGPD | Gestor vê só a própria equipe (ausências e ponto); CID e anexo do atestado só com permissão própria (RH e DP, a confirmar); salário só no grupo "Visualiza salário" |
| Reteste | Itens apontados em 15, 18 e 20/01 refeitos em 26/01 (a confirmar em 26/01) |

**O que ficou para depois:**

| Item | Motivo | Dono |
|---|---|---|
| Arquivo real de ponto (AEJ do RHiD) no sistema | Depende do registro LGPD do ponto (base legal e retenção) | Bruno / Tadeu |
| Leitura direta do RHiD (Control iD) com dado real | Já ligada ao sistema (aba "Leitura do RHiD": RH e DP veem, só o DP lê; decisão de 16/12), mas desligada até o usuário de integração, as respostas do chamado CIDINT-4490 e o item LGPD "Registro de ponto (RHiD)" confirmado pelo encarregado | Control iD / Tadeu |
| Colunas de VA, refeição e VT no relatório | Regra D5 | Meire |
| Saldos iniciais reais de férias | Relatório de férias do Alterdata | Meire |
| Marcar os dispensados de registro de ponto reais | Confirmar os 15 vínculos da 00002 e a VS Agropecuária | Maria Clara |
| Justificativa de ocorrência do ponto | Quem justifica e quem valida (a v2.4 diz "gestor justifica, RH valida"; o código usa o DP) | Bruno |
| Abrir o anexo do atestado pela tela e a trilha desse acesso | Botão ainda não feito (a regra e a trilha já existem no servidor) | Bruno |
| Alcance do "Visualiza salário" e "CID e anexo só RH e DP" | Confirmações pendentes | Tadeu |
| Decisões marcadas "Bruno decide" (formatos do anexo, sobreposição, limite de férias acumuladas, planilha de saldos, quem importa o ponto, entre outras) | Lista em `docs/decisoes-pendentes-bruno.md` | Bruno |
| Painel do gestor (contagem do dia da equipe) | Decisão do Bruno de 16/12: fica para depois | Bruno |
| Apontamentos não corrigidos até o reteste de 26/01 | Listados no roteiro de reteste | Bruno |
| Dependências externas atrasadas | Listadas no **Anexo**, com responsável, desde quando e situação | Cada responsável |

**Aceite:** declaro que a Onda 2 foi entregue conforme o escopo acima e que os itens que ficaram para depois, inclusive
as dependências do Anexo, estão registrados, com motivo e dono.

| | |
|---|---|
| Nome | Antonio Tadeu de Assis Damasceno |
| Assinatura | |
| Data | \_\_\_\_/\_\_\_\_/2027 |

## Anexo — Dependências externas (situação em 17/12/2026; atualizar em 26/01)

| Dependência | Responsável | Desde | Situação |
|---|---|---|---|
| Regra de VA, refeição e VT × presença (D5) | Meire | 30/10 (com a Meire desde 10/12) | aguardando |
| Complemento dos PJ e terceiros (colunas amarelas da planilha de 26/11), no mínimo os gestores dos PJ | Meire | 26/11 (reenvio 10/12) | aguardando; o prazo de 11/12 passou |
| Planilha com salário | Meire | 10/12 | aguardando |
| Relatório de férias do Alterdata (saldos iniciais) | Meire | 10/12 | aguardando |
| Funções repetidas | Ivonilda | 07/12 (reenvio 10/12) | aguardando |
| Dispensa de registro de ponto: os 15 da 00002 fora do AEJ e a VS Agropecuária | Maria Clara | 10/12 | aguardando |
| Usuário de integração só leitura e dúvidas da integração (CIDINT-4490) | Control iD | 10/12 | aguardando |
| Alcance do "Visualiza salário" e "CID e anexo do atestado só RH e DP" | Tadeu | 10/12 | a enviar |
| Base legal da Controladoria na finalidade Remuneração (AJ-2) | Tadeu | 18/11 | aguardando a confirmação do encarregado |
