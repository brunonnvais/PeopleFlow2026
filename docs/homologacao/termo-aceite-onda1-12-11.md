# Termo de aceite da Onda 1 do PeopleFlow — 12/11/2026

*Rascunho de 04/11/2026 para revisão do Bruno; os itens "a confirmar em 10/11" dependem dos testes de 04, 06 e 09/11.*

**Escopo da Onda 1 (v2.4):** entregas 1.0 (fundação e cadastro de colaboradores) e 1.1 (estrutura e aprovações),
homologadas no ambiente de teste da empresa (8443) com dados reais, pelo DP (Meire, 04/11), pelo RH (Ivonilda, 06/11) e
pelos gestores e pela Diretoria (09/11).

**O que foi entregue:**

| Área | O que está em uso |
|---|---|
| Acesso e segurança | Login pelo e-mail da empresa, senha provisória com troca no 1º acesso, "Esqueci a senha", grupos de usuários com permissões por tela, "ver salário" como permissão própria, trilha de auditoria e dupla checagem (toda alteração vai para aprovação) |
| LGPD | Registro dos tratamentos com base legal aprovada pelo encarregado; prazo de 180 dias do resultado da checagem do eSocial confirmado |
| Colaboradores | 494 colaboradores da folha carregados com conferência e aprovação; lista com busca, filtros e CSV; histórico de alterações; pedido de alteração e desligamento com aprovação |
| Empresas, cargos e funções | 6 empresas do grupo; 142 funções do Alterdata como Função – Nível (a planilha tem 146 linhas, 4 repetidas idênticas); salário só para quem pode ver |
| Checagem do eSocial | Leitura dos .zip do portal (vários do mesmo mês) e comparação com o cadastro; primeiro envio real pelo DP (a confirmar em 10/11) |
| Estrutura | Cópia dos centros de custo do Vértice, gestor por centro de custo, organograma, matriz de aprovadores, procuração e Central de aprovações (cópia do Vértice, gestor por centro de custo e organograma: a confirmar em 10/11) |
| Calendário | Feriados, tipos de efeito e emenda de feriados (campanha, formulário por gestor e aprovação) |
| Acompanhamento | Lista "Aguardando" (o que falta, de quem e de onde) e Pendências do RH |

**O que ficou para depois:**

| Item | Motivo | Dono |
|---|---|---|
| Centros de custo dos 494 colaboradores | A carga do DE → PARA não altera quem já está gravado; correção pela fila | Ivonilda / Meire |
| PJ e Terceiros | Falta o CPF deles | Ivonilda / Meire |
| Funcionário da empresa 00006 e funções sem nível | Dados a completar | Ivonilda / Meire |
| Transferência entre matriz e filial (P-140) e competência dos S-1200 (P-147) | Aguardam a resposta da Meire | Meire |
| Comparação de salário na checagem do eSocial e os 3 fluxos de salário | Ficaram para depois do aceite (decisão de 19/10) | Bruno |
| Aviso antes do descarte e "quem vê" no registro LGPD (AD-3, P-148, AD-4) | Aguardam as respostas P-149a–c | Tadeu |
| Apontamentos dos testes de 04, 06 e 09/11 | Os que não forem corrigidos em 10 e 11/11 viram reteste depois do aceite (T-04) | Bruno |
| Dependências externas atrasadas | Listadas no **Anexo**, com responsável, prazo e situação | Cada responsável |

**Aceite:** declaro que a Onda 1 foi entregue conforme o escopo acima e que os itens que ficaram para depois, inclusive
as dependências do Anexo, estão registrados, com motivo e dono.

| | |
|---|---|
| Nome | Antonio Tadeu de Assis Damasceno |
| Assinatura | |
| Data | \_\_\_\_/\_\_\_\_/2026 |

## Anexo — Dependências externas atrasadas (ClickUp, 04/11/2026)

| Dependência | Responsável | Prazo original → atual | Situação |
|---|---|---|---|
| API dos centros de custo do Vértice: endpoint testado e cadastro completo (credencial) | Alessandra | 23/10 → 04/11 | testando |
| Regra de VA, refeição e VT (D5) | Ivonilda e Meire | 30/10 | em atraso |
| Valores iniciais dos cadastros do RH: feriados, tipos de efeito (Jurídico valida) e faixas salariais | Ivonilda | 27/10 → 05/11 | em andamento |
| Serviço de e-mail do TI (link, senha provisória e "esqueci a senha") | TI | 30/10 | em atraso |
| Servidor definitivo do PeopleFlow (VPS) | Tadeu / Compras | sem data | requisição em Compras desde 30/10 |
| Definições do Tadeu: membros do grupo que vê salário e aprovador do Gestor de área | Tadeu | 30/10 | a fazer |
| Definição do Tadeu: data do treinamento dos pilotos (exigida para "100% entregue") | Tadeu | 04/11 | a fazer |
| Gestor por centro de custo da área piloto (D48) | Ivonilda | 04/11 | em andamento |
