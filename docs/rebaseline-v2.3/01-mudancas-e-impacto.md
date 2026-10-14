# Rebaseline v2.3 — o que mudou e o impacto no que já existe

*14/10/2026 · base: `docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.3.md` (vigente) comparada com a v2.1
(histórica). A v2.2 (09/10) não foi recebida; a v2.3 incorpora as mudanças dela.* Nenhuma decisão foi tomada aqui:
o que a v2.3 decide está marcado como na especificação; o que ela não resolve virou pergunta
(`../decisoes-em-aberto.md`) ou divergência (`../rebaseline-v2.1/05-divergencias-documentais.md`, DV-R21 a DV-R26).

## 1. O que mudou

### Da v2.2 (09/10/2026, incorporada pela v2.3)
- **API de centros de custo no Vértice**, pela Alessandra: contrato em 16/10, endpoint testado em 23/10 (D26).
- **Cronograma da Fase 1 em 3 ondas** (13/10/2026 a 26/01/2027), aceites em 12/11, 10/12 e 26/01, 2 dias úteis de
  correção e reteste por onda (D43, Seção 12.3).
- **Relatório de VA, refeição e VT × presença antecipado para a Onda 2** (entrega 1.2), antes na 2.3 (D41).
- Integração financeira do módulo C por API no Vértice, na Fase 2 (D42); equipe: Bruno, com apoio da Priscila (D36).
- UX, segurança, LGPD e treinamento dentro do desenvolvimento, sem item próprio; **segurança desde a Onda 1, LGPD nas
  Ondas 2 e 3** (D44, com alerta).

### Da v2.3 (14/10/2026)
- **47 funcionalidades** (eram 41). Novas, todas na entrega 1.1:
  - **42** Gestor por centro de custo/departamento e vínculo das pessoas à estrutura (dono: Ivonilda; piloto até 04/11, D48);
  - **43** Calendário de feriados e dias emendados (cadastro do RH, 36);
  - **44** Tipos de efeito da emenda (cadastro, sem valores fixos);
  - **45** Emenda de feriados (pedido do AAV; aprovação gestor → RH → diretor **dentro da Central de Interações**, sem tela própria);
  - **46** Etiquetas de regime de contratação (cadastro do RH; o regime do colaborador vem dessa lista; CLT é o padrão);
  - **47** Delegação temporária de gestor.
- **01** passa a ser **organograma gráfico em cascata** (expandir/retrair, nome até a liderança, abaixo cargo e
  quantidade, toda caixa abre os dados do colaborador; regras G1 a G11, D47).
- **Onda 1 = entregas 1.0 e 1.1** (Convenções; D46): a Onda 1 passa a incluir também 42 a 47 e o organograma gráfico,
  **sem mover os aceites**, consumindo a margem de 20% a 30%. **Falta Bruno e Priscila confirmarem que cabe, com
  estimativa de horas** (D46, passo 12).
- **Datas de teste da Onda 1:** Meire (DP) **04/11** (carga, cadastro, auditoria e eSocial); Ivonilda (RH) 05/11;
  gestores e AAV 09/11; correção 10 e 11/11; aceite 12/11. (O cronograma de 09/10 tinha a Meire em 29/10.)
- **Estrutura:** E8 [DEF] — a folha traz **empresa, centro de custo, departamento e turno** de cada pessoa e **a carga
  (40) deve trazer esses campos**; o gestor de cada centro de custo é informado pelo RH (42). E9 [DEF] — **um, e só um,
  gestor por centro de custo/departamento**, que define o formulário da emenda, o aprovador padrão e a árvore.
- **Aprovações:** nenhuma aprovação do PeopleFlow tem tela própria fora da Central de Interações (9.1, [DEF]).
- **40:** "fixar o CSV como formato de carga; evitar leitura de PDF" (Seção 11, Integrações).
- Novas decisões D45 a D50 (D46 com confirmação do desenvolvimento em aberto; D48 demais áreas, D49 canal de
  divulgação e D50 regras da delegação em aberto).

## 2. Impacto no que já foi construído (M0, dados fictícios)
| Funcionalidade | Impacto da v2.3 | Ação |
|---|---|---|
| 35 Perfis | Nenhum ("inclusive salários (D25)" já estava) | — |
| 36 Parametrização | Passa a ter conteúdo previsto na 1.1: calendário (43), tipos de efeito (44), etiquetas de regime (46), nível de corte da liderança (G6). Passo 6: Bruno confirmar que a 36 está na Onda 1 | Confirmação do desenvolvimento (seção 4) |
| 37 Auditoria / D10 | Nenhum: "qualquer alteração exige dupla checagem e aprovação" continua; P-23 sem resposta | — |
| 38 Grids | Nenhum | — |
| 39 Cadastro | (a) **Regime/vínculo**: virá do cadastro de etiquetas (46, na 1.1), "sem segunda fonte"; hoje é texto livre (P-60). (b) **Campos da folha** (E8): empresa, centro de custo, departamento e turno devem vir na carga; o cadastro atual não os tem | P-60 atualizada; **P-77** (em que entrega e como esses campos entram) |
| 40 Importador | CSV fixado como formato de carga (já é o que o importador aceita). A carga deve trazer os campos da E8 | P-76 parcialmente respondida; P-77 |
| 41 eSocial | A v2.3 mantém "salário do S-1200 visível só ao perfil DP" (41, D39); hoje **ninguém** vê (P-72) | **DV-R21** (para ciência do Tadeu) |
| Regra de agentes "systemKey para regra que nomeia perfil oficial" | Já superada pela P-72 para o S-1200; a systemKey continua só para a P-63 (ADMIN oficial não pode ser inativado) | `CLAUDE.md` atualizado |

Nada do que foi construído precisa ser desfeito. Nenhum código foi alterado nesta rebaseline.

## 3. Pauta do Tadeu: o que a v2.3 respondeu
| Item | Situação depois da v2.3 |
|---|---|
| 21 (Onda 1 só com a M0?) | **Respondido (D46):** a Onda 1 inclui a 1.1 e as funcionalidades 42 a 47. A **F-06 fica substituída** |
| 22 (teste da Meire) | A data passou para **04/11**; continua valendo: dados reais só com a P-23 e o registro LGPD |
| 7 (vínculo livre ou lista) / P-60 / P-73 | **Respondido em parte:** etiquetas de regime são cadastro do RH (46, na 1.1); calendário (43) e tipos de efeito (44) também |
| 24 (formato do arquivo) / P-76 | **Respondido em parte:** CSV é o formato da carga; quem gera o arquivo continua aberto |
| 2 e 4 (chave, CPF, empresa) | A folha traz a empresa (E8); a chave continua aberta |
| DV-R16 e DV-R19 | Resolvidas pela própria v2.3 (D46 e D41) |

## 4. Pedidos da v2.3 ao desenvolvimento (Bruno e Priscila)
1. **D46 / passo 12:** confirmar que 42 a 47 e o organograma gráfico cabem na Onda 1 sem mover o aceite de 12/11, com
   estimativa de horas, e como ficam os testes de 04/11, 05/11 e 09/11.
2. **Passo 6:** confirmar a parametrização (36) na Onda 1; se a média salarial (D3) realmente bloqueia a Onda 1; a
   dedicação de cada um (D36).
3. **Passo 18 / D50:** conferir como funciona a concessão de procuração do Vértice e propor as regras da delegação (47).

## 5. O que NÃO muda
- Ordem das entregas (1.0 → 1.1 → 1.2 → 1.3 → …) e marco só com o piloto usando (D37). A Onda 1 junta 1.0 e 1.1 no
  calendário; **iniciar a 1.1 continua dependendo de autorização explícita do Bruno.**
- Regra do projeto: nenhum dado real sem o registro LGPD (a v2.3 mantém, na Seção 11 e no passo 9, o registro da
  ferramenta de IA e da retenção **antes da carga**; ver DV-R18 e DV-R22).
- Stack (P1/D30), D10, perfis como dados, autorização no servidor.
