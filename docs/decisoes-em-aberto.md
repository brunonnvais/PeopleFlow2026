# Decisões em aberto e pendências — PeopleFlow v2.1

Fonte: Especificação v2.1 (Seção 10) e R0 (`rebaseline-v2.1/05` e `09`). Nenhuma decisão [EM ABERTO] é resolvida aqui; nenhuma [PROPOSTA] é tratada como [DEF].

## A. Decisões em aberto da v2.1
| ID | Tema | Situação na v2.1 | Afeta |
|---|---|---|---|
| D3 | Média de mercado | Fonte em aberto (Catho ou Salários.com); **campo preenchido manualmente até a decisão** | F02 (M1) |
| D5 | Regra de VA e refeição | A descrever | F08, tarefa 1.2.9 |
| D7 | Background check | Cargos, pesquisa, fornecedor, SLA | F13 (2.1) |
| D9 | Elegibilidade de benefícios | Após política de benefícios | F08 (2.3) |
| D24 | De-para da folha | Adiado; carga traz o dado como está | F40 |
| D26 | API de centros de custo | Contrato, frequência, prazo | F03 (M1) |
| D27 | API do P2P | Contrato | F06/F07 (M3) |
| D28 | Sistema de ponto | ControlID em implantação; layout não avaliado | F05 (M2) |
| D29 | Matriz de aprovadores | Validar Seção 9.1 | F32 (M1) |
| D30 | Back-end | **Node.js a confirmar** (tarefa 0.1) | Toda a stack |
| D32 | NR-1 | Responsável a definir | F27 |
| D36 | Equipe | Quais desenvolvedores e dedicação | Prazo |
| D40 | Central de Interações única | Time e prazo a definir; modelo 1B agora, 1C no destino, adaptador provisório | F32 (M1) |

## B. Pendências técnicas
| ID | Pendência | Situação |
|---|---|---|
| T-01 | **[PENDÊNCIA TÉCNICA — MODELO A SER FORNECIDO PELA PRISCILA]** padrão do ImobGest | Checklist em `padrao-imobgest-pendente.md` |
| T-02 | Runtime definitivo (Node.js?) | Provisório: Node.js LTS (ADR 0002) |
| T-03 | Autenticação | Nada decidido (padrão da casa) |
| T-04 | Acesso a dados e migrations | Nada decidido para a aplicação (ADR 0004) |
| T-05 | CI/CD de plataforma e deploy | `npm run ci` local até o padrão da casa |

## C. Divergências documentais (v2.1 prevalece)
Lista completa em `rebaseline-v2.1/05-divergencias-documentais.md` (DV-R01 a DV-R11). As que tocam a M0: **DV-R01 (D10)** — não reduzir a dupla checagem a "dado sensível"; **DV-R06** definição de pronto continua [PROPOSTA]; **DV-R09** salário do S-1200 por permissão concedida ao DP, nunca regra pelo nome do perfil.

## D. Perguntas antes de cada parte da M0
Lista completa em `rebaseline-v2.1/09-perguntas-antes-da-reescrita.md` (P-01 a P-31).
