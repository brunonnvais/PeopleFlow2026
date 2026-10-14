> **Origem:** documento da R0, escrito em 07/10/2026 no repositório do PROTÓTIPO .NET (`C:\Projetos\PeopleFlow`, branch `rebaseline/peopleflow-v2.1`). Caminhos de código, testes e ADRs citados aqui referem-se àquele repositório (tag `prototype/v2.0-dotnet-sprint3-approved`), não a este.

# 09 — Perguntas antes da reescrita

**Bloqueadoras** = sem resposta, a M0 não começa (ou não fecha). As demais podem seguir em paralelo.

## Bloqueadoras para iniciar a M0
| # | Pergunta | Por quê |
|---|---|---|
| P-01 | Qual o runtime do back-end? **Node.js confirmado** (versão)? Framework HTTP? | D30 / P1 "Node.js [EM ABERTO], tarefa 0.1" |
| P-02 a P-13 | Padrão técnico do ImobGest: estrutura de pastas, acesso MySQL, migrations, autenticação, autorização, componentes/grids, APIs, erros, logging, testes, CI/CD, segredos (detalhe no doc 04) | v2.1 exige reaproveitar os componentes/padrões do ImobGest; sem acesso nada foi levantado |
| **P-30** | **Como teremos acesso ao ImobGest** (repositório, documentação, biblioteca de componentes, pessoa de referência)? | **Respondida em 08/10/2026:** o padrão do ImobGest foi recebido (`padrao-casa/`; T-01 em `decisoes-em-aberto.md`) |
| P-15 | Novo repositório para a v2.1 ou o mesmo repositório com o protótipo isolado? | Recomendação: novo repositório (doc 04) |
| P-16 | A adaptação da definição de pronto (Claude Code → testes → revisão por outro agente/modelo → QA → Bruno aprova → piloto homologa → produção) é aceita como equivalente à regra 9.2? | Regra 9.2 é [PROPOSTA]; nosso cenário não tem "outro desenvolvedor" |
| D36 | Quais desenvolvedores e com que dedicação? | Sem isso não há prazo (v2.1, Seção 11) |

## Bloqueadoras para a carga com dados reais (0.8) e para fechar a M0
| # | Pergunta |
|---|---|
| P-25 | A conversão PDF → CSV será feita por IA (qual ferramenta, contrato/plano, retenção, autorização, base legal, responsável) ou localmente? (doc 07) **Anotação de 09/10/2026:** o cronograma de 09/10 fixa a importação do Alterdata **em CSV, sem PDF**; se confirmado, a conversão PDF → CSV (e a IA) deixa de ser necessária. **Pendente de confirmação** **Respondida pela v2.4 (D52, C1):** conversão por IA (Claude), com uso aprovado pelo Antonio Tadeu; o sistema lê Excel. A retenção continua aberta (P-27). |
| P-26 | Quem autoriza formalmente o envio de dados reais e quem é o responsável LGPD? **Respondida pela v2.4 (D56, C9):** o encarregado da LGPD é o Antonio Tadeu, que aprova o uso da IA. |
| P-27 | Retenção dos arquivos (PDF, CSV, XML, relatório de erros) no PeopleFlow e fora dele **Continua em aberto na v2.4 (C9):** "retenção [EM ABERTO]". Bloqueia o registro LGPD completo e, por isso, qualquer dado real. |
| P-31 | Ambiente de homologação com dados reais: onde, com que controle de acesso? (9.2 exige homologar com dados reais) |

## Funcionais da M0 (F39, F40, F41) — podem ser respondidas durante a 0.1
| # | Pergunta |
|---|---|
| P-17 | Campos mínimos do F39 além de matrícula, admissão, função, vínculo e unidade: nome, CPF, empresa (os 493 estão em dois códigos de empresa)? (Mesma pergunta que a P-17 em `decisoes-em-aberto.md`, seção E, onde está o efeito no código.) |
| P-18 | "Vínculo" no F39 = CLT apenas, ou também PJ/terceiro (que são F18/F19 na 2.2)? (Ligada à P-60 em `decisoes-em-aberto.md`: vínculo livre ou lista fechada.) |
| P-19 | "Unidade" = Filial, Local, ou Ceagesp/Anhanguera? Relação com o centro de custo (que só chega na M1)? |
| P-20 | "Função" é texto como no Alterdata (D24: dado como está) ou ligada a cargo (F02, M1)? |
| P-21 | Quem vê o cadastro: RH, GESTOR (só a equipe?), COLABORADOR (só o próprio)? |
| P-23 | **D10 no cadastro**: quem faz a segunda checagem/aprovação de uma alteração do DP e da carga em lote? Enquanto não houver resposta, o portão existe e nenhum fluxo é inventado (DV-R01) (Mesma pergunta que a P-23 em `decisoes-em-aberto.md`, seção E, onde está o efeito no código.) |
| P-24 | Chave de unicidade/idempotência do colaborador: CPF? matrícula + empresa? (Mesma pergunta que a P-24 em `decisoes-em-aberto.md`, seção E, onde está o efeito no código.) |
| P-28 | F41: comparar "salário diferente" com o quê, se o F39 não guarda salário? (Mesma pergunta que a P-28 em `decisoes-em-aberto.md`, seção E, onde está o efeito no código.) |
| P-29 | F41: versão do leiaute do eSocial; validar assinatura do XML? (Mesma pergunta que a P-29 em `decisoes-em-aberto.md`, seção E, onde está o efeito no código.) |
| P-22 | F41: aceitar "salário do S-1200 só ao perfil DP" como permissão específica concedida ao DP via seed (não regra por nome de perfil)? (DV-R09) **Encaminhada pela P-72 (13/10/2026, `decisoes-em-aberto.md`):** a regra por perfil foi removida; nesta fase ninguém vê o valor; quando P-28 e P-48 forem decididas, o acesso virá de uma permissão da matriz (que pode ser concedida ao DP no seed, como dado). **v2.4 (41, D54):** "ver salário" é permissão dada a grupos; estar no DP não dá acesso por si só. |
| C.1 #6/#22 | Níveis de sigilo (quantos, o que cada um vê) e combinação de vários perfis |

## Para a M1 (não bloqueiam a M0)
| # | Pergunta |
|---|---|
| DV-R02 | E3 (superior imediato) será promovido a [DEF]? O backlog o trata como obrigatório e a v2.1 o usa como aprovador padrão |
| DV-R03 | E2.3 (sinalizar posições de centro inativado) será aprovado? |
| DV-R04 | Regra da numeração 1 / 1.1 / 1.1.1 |
| DV-R05 | Importação das políticas salariais entra no escopo? Origem do "salário praticado" (folha, política, manual)? |
| P-14 | A Central existente (ImobGest/Vértice) expõe API a sistemas externos (modelo 1B)? Quem é o dono técnico? (D40) |
| D26, D29 | Contrato/prazo da API de centros de custo; matriz de aprovadores |
| C.1 #36–#38 | Unicidade de cargo; auditoria de salário; nível que vê salário (do WIP F02) |
