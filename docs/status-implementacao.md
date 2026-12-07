# Status da implementação — PeopleFlow v2.1

> Criado em 02/12/2026 (o arquivo não existia em nenhuma branch). Atualizar a cada mudança de ambiente ou versão.

## Ambientes

| Ambiente | Endereço | Onde roda | Versão | Situação |
|---|---|---|---|---|
| **Homologação (atual)** | **https://peopleflow-hmg.serbom.com.br** | CT101 da Lustoza (`10.108.0.4:5090`, Ubuntu 24.04, MySQL 8.4, Node 24), atrás do firewall HTTPS | `checkpoint/1.2.9-previa-ordenacao` | **Em uso desde 02/12/2026.** Dados vindos da 8443 (sha256 conferido). Aceite dos pilotos em 04/12. |
| Homologação antiga (8443) | `https://<PC do Bruno>:8443` | Docker no computador do Bruno | `checkpoint/1.2.9-previa-ordenacao` | **Antiga, sem uso.** No ar até o Bruno decidir desligar (depois do aceite de 04/12). Volumes e cópias guardados. |

## Pendências do ambiente novo

- **E-mail:** sem SMTP até a caixa `peopleflow@serbom.com.br` existir. Até lá, "reenviar acesso" e "esqueci a senha" não enviam; acesso provisório pelo `deploy/servidor/acesso-provisorio.mjs`. Ao ligar: seção 9 do `docs/homologacao/publicacao-lustoza.md` (trava da fila antes da senha da caixa).
- **DNS interno (`SRVANG-AD01`):** em 02/12 às 16h o nome ainda não resolvia por dentro da rede (só pelo DNS público).
- **Firewall:** limite de IPs, 250 MB e 15 min a confirmar com o Henrique (o upload grande fica para o teste do eSocial).
- **Cópia diária às 02:00 no CT101:** conferir na manhã seguinte e baixar para `peopleflow-backups\servidor\`.

## Aguardando terceiros

> Regra de andamento (Bruno, 07/12): o que depende só do time é feito já; o que depende de outra pessoa não trava, fica aqui e o trabalho segue. "Desde" = data do pedido registrada (ou do arquivo enviado); "a confirmar" quando não há registro.

| O quê | Quem | Desde | O que destrava |
|---|---|---|---|
| Nova data do aceite da Onda 1 (proposta: sex 11/12) | Tadeu | 04/12 (aceite vencido) | Marcar os testes dos pilotos e o aceite |
| Grupo "Visualiza salário": alcance do gestor — só a equipe ou todos (P-153) | Tadeu | 16/11 (AG-6) | Regra final de salário para gestores |
| Aprovação por pessoa ou por papel | Tadeu | a confirmar | Matriz de aprovação (D29) e pedidos de teste da Diretoria |
| Ponto: itens 2–5 da D28 (API do FLIT, fim da convivência P-152, Onda 2 só com AFD P-150b, registro LGPD do ponto P-151) | Tadeu | 09/11 (D28 decidida: ControlID) | Ponto com arquivo real (B2), batidas e faltas (B5), ponte do FLIT (B6) |
| Escopo do pedido da Ivonilda de 03/12 (atestado pelo colaborador, relatório de faltas) e acesso do colaborador (P-158) | Tadeu | 03/12 | Solicitação pelo colaborador (B3) e faltas D+1 (B5) |
| Feriados, tipos de efeito e faixas salariais (valores) | RH/DP e Jurídico | 30/10 (D55) | Valores reais nos cadastros. **[DIVERGÊNCIA DOCUMENTAL]**: AG-2 (Tadeu, 16/11) diz "valem os valores iniciais do sistema" e T-09/P-123 dizem que a emenda não passa pelo Jurídico — confirmar se ainda há algo a esperar |
| Teste do RH (roteiro da Onda 1) | Ivonilda | 04/12 | Aceite da Onda 1 |
| Regra de VA, refeição e VT (D5) e origem da cobrança do fornecedor (P-119) | Ivonilda e Meire | 30/10 (venceu; novo prazo no ClickUp: 18/12) | Relatório VA/VT × presença (F08, D41) |
| Gestores da Ceagesp e do Agro | Solange | 18/11 (planilha enviada) | Gestor por ficha nesses centros de custo (sai o nome provisório) |
| Planilha dos PJ e terceiros; departamentos sem par no DE→PARA | Meire | 26/11 (PJ); 17/11 (19 departamentos) | Ficha dos PJ (troca do nome provisório pela ficha, com aprovação); DE→PARA completo; a faixa "provisório" sai do quadro |
| Planilha de saldos iniciais de férias; valores do limite de acúmulo e do alerta | Meire (DP) e RH/DP | a confirmar | Carga de saldos e alertas (B4 da Onda 2) |
| Exportação AEJ completa do RHiD (o exemplo cobre só 21 e 22/10) | DP / Control iD | 04/11 (P-150a) | Leitura do AEJ (o AFD já serve para as batidas) |
| Caixa "não responda" no Microsoft 365 (SMTP autenticado, sem MFA) | Administrador do Microsoft 365 | 02/12 | E-mails de acesso e "Esqueci a senha" no CT101 (seção 9 do runbook, com a trava da fila) |
| Credencial de teste da API RHiD (somente leitura, se houver) e respostas às perguntas da Control iD | Control iD | 07/12 (perguntas em `docs/planos/1.2.10-e-onda-2-plano-07-12.md`) | Adaptador RHiD contra a API real (até lá, simulador) |
| Firewall: limite de IPs, 250 MB e 15 min | Henrique | 02/12 | Teste de upload do eSocial pelo endereço público |

## Onde está o detalhe

- Runbook e registros: `docs/homologacao/publicacao-lustoza.md`.
- Mudança de 02/12: `docs/homologacao/roteiro-mudanca-dados-2026-12-02.md`.
