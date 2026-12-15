# Status da implementação — PeopleFlow v2.1

> Criado em 02/12/2026 (o arquivo não existia em nenhuma branch). Atualizar a cada mudança de ambiente ou versão.

## Ambientes

| Ambiente | Endereço | Onde roda | Versão | Situação |
|---|---|---|---|---|
| **Homologação (atual)** | **https://peopleflow-hmg.serbom.com.br** | CT101 da Lustoza (`10.108.0.4:5090`, Ubuntu 24.04, MySQL 8.4, Node 24), atrás do firewall HTTPS | `checkpoint/1.2.10-pedidos-tadeu` (desde 15/12, commit `64bb8d9`) | **Em uso desde 02/12/2026.** Dados vindos da 8443 (sha256 conferido). Aceite dos pilotos em 04/12. |
| Homologação antiga (8443) | `https://<PC do Bruno>:8443` | Docker no computador do Bruno | `checkpoint/1.2.9-previa-ordenacao` | **Antiga, sem uso.** No ar até o Bruno decidir desligar (depois do aceite de 04/12). Volumes e cópias guardados. |

## Situação em 15/12/2026

- **1.2.10 publicada no CT101** (NSI-234): `checkpoint/1.2.10-pedidos-tadeu`, PR #1. Cópias "antes-1.2.10" e "depois-1.2.10" baixadas com o sha256 conferido; `/health/live` 200. Registro em `docs/homologacao/publicacao-lustoza.md`.
- **Ondas 2 e 3 na `develop`** (NSI-235), **sem publicar**: PR #2 (Onda 2, `1e1a5ff`) e PR #3 (Onda 3, `c77137f`), com unit, integração e navegador verdes. A dispensa de registro de ponto (NSI-238) está na `develop`; chega ao CT101 com a 1.3.0 (roteiro `docs/homologacao/roteiro-subida-1.3.0-ct101.md` na develop).
- **PR #4 (docs) mesclado** em 15/12 (`cf18014`): roteiros dos pilotos da Onda 2, guia da dispensa, decisões pendentes, cobranças e protótipo .NET arquivado.
- **PR #5 mesclado** em 15/12 (`9bef9b4`, `feature/onda3-justificativa-p2p`; teste de navegador da tela "Justificar" e prévia a 1366 e 375 px) (NSI-12: justificativa do gestor direto em presença × ponto; NSI-13/AM-12: `PF_PONTO_JUSTIFICATIVA_RH` **desligada**; a permissão nova não está em nenhum grupo — o ADMIN concede em Grupos).
- **1.3.0 (Ondas 2 e 3, PRs #4 e #5) pronta e NÃO publicada (15/12, 15:31):** develop `9bef9b4` com unit 844/844, integração 163/163, navegador 246/246, lint e prettier ok. A publicação parou na conferência de uso: houve acesso às 15:28 (carga da tela de entrada, sem chamada à API; o log não diz quem) e o `journalctl` pede senha, então não dá para ver os 15 minutos inteiros. Espera o Bruno confirmar. Ao publicar: tag `checkpoint/1.3.0`, 8 migrações (26 → 34: `20261126090000_p2p_access_events`, `20261208090000_time_punches`, `20261208100000_rhid_read`, `20261208110000_absences`, `20261209090000_time_justifications`, `20261210090000_aej_journal`, `20261211090000_time_clock_exemption`, `20261214090000_grupos_tadeu_10_12`), `PF_PONTO_JUSTIFICATIVA_RH` fora do `.env` (desligada) e a permissão nova sem grupo.
- **Cópia do repositório .NET (15/12):** `git bundle` completo (3 branches e a tag, com o `9bc495c`) em `OneDrive - SERBOM ARMAZENS GERAIS FRIGORIFICOS LTDA\Backups PeopleFlow\repositorio-dotnet\peopleflow-dotnet-20261215.bundle` (5,3 MB, sha256 `51d2e99c…`). `git bundle verify` ok e clone de teste ok. Para restaurar: `git clone <bundle> PeopleFlow`.
- **Ambiente dos pilotos da Onda 2 (NSI-237):** proposta de uma segunda instância no CT101 com banco próprio e dados fictícios, entregue ao Bruno em 15/12; nada criado. Os roteiros seguem com o endereço [A CONFIRMAR PELO BRUNO].
- **Protótipo .NET arquivado** (NSI-236, decisão AN-1): só histórico, tag `prototype/v2.0-dotnet-sprint3-approved`. O aviso "ARQUIVADO" no README e no CLAUDE.md de lá está no commit `9bc495c`, **só local**: o repositório .NET (`C:\Projetos\PeopleFlow`) **não tem remoto**, então não há push (Bruno, 15/12). A cópia fica só nesse computador.

## Pendências do ambiente novo

- **E-mail:** sem SMTP até a caixa `peopleflow@serbom.com.br` existir. Até lá, "reenviar acesso" e "esqueci a senha" não enviam; acesso provisório pelo `deploy/servidor/acesso-provisorio.mjs`. Ao ligar: seção 9 do `docs/homologacao/publicacao-lustoza.md` (trava da fila antes da senha da caixa).
- **DNS interno (`SRVANG-AD01`):** em 02/12 às 16h o nome ainda não resolvia por dentro da rede (só pelo DNS público).
- **Firewall:** limite de IPs, 250 MB e 15 min a confirmar com o Henrique (o upload grande fica para o teste do eSocial).
- **Cópia diária às 02:00 no CT101:** conferir na manhã seguinte e baixar para `peopleflow-backups\servidor\`.

## Datas e decisões que o repositório segue (07/12)

- **Onda 2 — Férias e ponto: 07/12/2026 a 27/01/2027** (ClickUp: construção até 14/01, Meire 15/01, Ivonilda 18/01, gestores 20/01, reteste 26/01, aceite 27/01). **[DIVERGÊNCIA DOCUMENTAL]**: a Especificação v2.4 (§12.3, D43) e o Registro de Responsáveis dizem Onda 2 de 11/11 a 10/12; vale o ClickUp (Bruno, 07/12). A especificação não é alterada.
- **Aceite da Onda 1:** venceu em 04/12; nova data proposta: sex 11/12 (aguarda o Tadeu).
- **D28 (fonte do ponto): decidida — ControlID/RHiD** (Tadeu, 09/11, registrado no ClickUp). Itens 2 a 5 da D28 continuam em aberto (abaixo).
- **Feriados, faixas salariais e tipos de efeito:** valem os valores iniciais do sistema (AG-2, Tadeu, 16/11); a emenda e os tipos de efeito **não** passam pelo Jurídico (P-123/T-09, Tadeu, 19/10). Saiu de "Aguardando terceiros" em 07/12.

## Aguardando terceiros

> Regra de andamento (Bruno, 07/12): o que depende só do time é feito já; o que depende de outra pessoa não trava, fica aqui e o trabalho segue. "Desde" = data do pedido registrada (ou do arquivo enviado); "a confirmar" quando não há registro.

| O quê | Quem | Desde | O que destrava |
|---|---|---|---|
| Nova data do aceite da Onda 1 (proposta: sex 11/12) | Tadeu | 04/12 (aceite vencido) | Marcar os testes dos pilotos e o aceite |
| Grupo "Visualiza salário": alcance do gestor — só a equipe ou todos (P-153) | Tadeu | 16/11 (AG-6) | Regra final de salário para gestores |
| Aprovação por pessoa ou por papel | Tadeu | a confirmar | Matriz de aprovação (D29) e pedidos de teste da Diretoria |
| Ponto: itens 2–5 da D28 (API do FLIT, fim da convivência P-152, Onda 2 só com AFD P-150b, registro LGPD do ponto P-151) | Tadeu | 09/11 (D28 decidida: ControlID) | Ponto com arquivo real (B2), batidas e faltas (B5), ponte do FLIT (B6) |
| Escopo do pedido da Ivonilda de 03/12 (atestado pelo colaborador, relatório de faltas) e acesso do colaborador (P-158) | Tadeu | 03/12 | Solicitação pelo colaborador (B3) e faltas D+1 (B5) |
| Base legal da finalidade "Remuneração" com a Controladoria (AA-18a, AJ-2): confirmação como encarregado | Tadeu | 18/11 (pedido no 8443, 10:32) | PR da `feature/finalidade-controladoria` (fica fora dos PRs até a confirmação) |
| Teste do RH (roteiro da Onda 1) | Ivonilda | 04/12 | Aceite da Onda 1 |
| Regra de VA, refeição e VT (D5) e origem da cobrança do fornecedor (P-119) | Ivonilda e Meire | 30/10 (venceu; novo prazo no ClickUp: 18/12) | Relatório VA/VT × presença (F08, D41) |
| Gestores da Ceagesp e do Agro | Solange | 18/11 (planilha enviada) | Gestor por ficha nesses centros de custo (sai o nome provisório) |
| Planilha dos PJ e terceiros; departamentos sem par no DE→PARA | Meire | 26/11 (PJ); 17/11 (19 departamentos) | Ficha dos PJ (troca do nome provisório pela ficha, com aprovação); DE→PARA completo; a faixa "provisório" sai do quadro |
| Planilha da folha com a coluna "salário", uma vez só (P-159 b); aprova outra pessoa do DP (P-160) | Meire (DP) | a confirmar (P-159 respondida em 17/11; a carga de 28/10 veio sem a coluna) | Salário na ficha e teste da máscara (AA-17) na homologação |
| Grafia das funções repetidas (lista `funcoes-repetidas-para-RH-DP-07-12.xlsx`, fora do Git; revisão da Priscila de 04/12) | RH e DP | 07/12 | Tabela de funções sem repetição; a lista fechada da ficha fica limpa |
| Planilha de saldos iniciais de férias; valores do limite de acúmulo e do alerta | Meire (DP) e RH/DP | a confirmar | Carga de saldos e alertas (B4 da Onda 2) |
| Exportação AEJ completa do RHiD (o exemplo cobre só 21 e 22/10) | DP / Control iD | 04/11 (P-150a) | Leitura do AEJ (o AFD já serve para as batidas) |
| Caixa "não responda" no Microsoft 365 (SMTP autenticado, sem MFA) | Administrador do Microsoft 365 | 02/12 | E-mails de acesso e "Esqueci a senha" no CT101 (seção 9 do runbook, com a trava da fila) |
| Credencial de teste da API RHiD (somente leitura, se houver) e respostas às perguntas da Control iD | Control iD | 07/12 (perguntas em `docs/planos/1.2.10-e-onda-2-plano-07-12.md`) | Adaptador RHiD contra a API real (até lá, simulador) |
| Firewall: limite de IPs, 250 MB e 15 min | Henrique | 02/12 | Teste de upload do eSocial pelo endereço público |

## Onde está o detalhe

- Runbook e registros: `docs/homologacao/publicacao-lustoza.md`.
- Mudança de 02/12: `docs/homologacao/roteiro-mudanca-dados-2026-12-02.md`.
