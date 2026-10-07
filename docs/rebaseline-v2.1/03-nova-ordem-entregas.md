> **Origem:** documento da R0, escrito em 07/10/2026 no repositório do PROTÓTIPO .NET (`C:\Projetos\PeopleFlow`, branch `rebaseline/peopleflow-v2.1`). Caminhos de código, testes e ADRs citados aqui referem-se àquele repositório (tag `prototype/v2.0-dotnet-sprint3-approved`), não a este.

# 03 — Nova ordem de entregas (Fase 1: M0 → M3)

Fonte: v2.1, Seção 12 e 9.2; D33 (Definido, "a validar com o AAV"); D37 (Definido: "Marco = entrega aceita e em uso pelo piloto"). A Seção 9.2 ainda marca os marcos como [PROPOSTA] — divergência interna registrada no doc 05 (DV-R07). Backlog v0.4 detalha as tarefas.

**Código pronto NÃO fecha marco.** Cada marco só fecha com o critério de adoção cumprido pelos pilotos.

| Marco | Entrega | Funcionalidades | Pilotos | Depende de | Critério de adoção (backlog v0.4) |
|---|---|---|---|---|---|
| **M0** | **1.0 Fundação e cadastro de colaboradores** | F35, F36, F37, F38, F39, F40, F41 · repositório, ambientes e instruções para a IA · carga inicial dos 493 | Meire (DP) e Ivonilda (RH) | Definição da stack (Node.js, tarefa 0.1) e da equipe (D36); relatórios do Alterdata; registro da ferramenta de IA e retenção (LGPD) | **Meire carregou os 493, a contagem bate com o Alterdata e ela mantém admissões e desligamentos no PeopleFlow** |
| **M1** | 1.1 Estrutura e aprovações | F01, F02, F03, F32, F33 · matriz de aprovadores | Ivonilda (AAV valida a estrutura) | D26 (API de centros de custo); D40 (Central única, com adaptador provisório); D29 | Ivonilda e AAV navegam organograma e cargos e salários; a primeira aprovação circula pelo adaptador/Central |
| **M2** | 1.2 Jornada: férias e ponto | F04, F05 | Meire | Saldos de férias em planilha do DP; D28 (ControlID) | O DP controla saldos de férias e a lista diária de faltas no PeopleFlow e abandona a planilha |
| **M3** | 1.3 Presença e painel do gestor | F06, F07, F30 | Meire e Ivonilda | D27 (API do P2P) | Gestores veem equipe e presença; "presentes agora" funciona em simulação de evacuação |

Fases seguintes (sem marco nomeado): 2.1 (10–16, 34), 2.2 (17–20), 2.3 (08, 09), 2.4 (21, 22, 24, 29), 3.1 (23, 27, 28), 3.2 (25, 26, 31). Ordem da Fase 2 revisável ao fim da Fase 1 (D33).

**Marcos de dependência** (dono fora do time do PeopleFlow): API de centros de custo (D26, time Ativa 1.0) · Central de Interações única (D40, time a definir) · API de eventos do P2P (D27, time P2P) · layout do ControlID (D28).

## Horas dos pilotos (v2.1, 12.1 [PROPOSTA], a validar com elas)
| Marco | Ivonilda | Meire |
|---|---|---|
| M0 | 5–10 h | **45–75 h** (conferência da carga) |
| M1 | 30–45 h | 10–15 h |
| M2 | 10–15 h | 40–60 h |
| M3 | 15–25 h | 15–20 h |

## Efeito sobre o planejamento existente
- `docs/backlog/entrega-1.1.md` (plano de engenharia da v2.0, sprints 1–6) fica **HISTÓRICO**. O planejamento vigente é este documento e o `06-backlog-M0.md`.
- O trabalho dos Sprints 1–3 (F35/F36/F37/F38/F03/F01 no protótipo) vira conhecimento reaproveitável (docs 02 e 08), não entrega em produção.
