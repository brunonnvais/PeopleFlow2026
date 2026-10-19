# PeopleFlow — Reavaliação da estimativa da Onda 1 (para 23/10/2026)

*Preparada em 19/10/2026 pelo Bruno, para o Antonio Tadeu, com cópia para a Priscila · base: Especificação Funcional
v2.4 e a estimativa de 16/10 (`estimativa-onda1-16-10.md`).* Na reunião de 23/10, os números da seção 1 são atualizados
com as horas da semana até 22/10.

> **Atualização de 19/10 (decisões do Tadeu, documento de decisões 19/10):** os números de horas e a ordem atualizados
> estão no plano de impacto aprovado pelo Bruno (`impacto-decisoes-tadeu-19-10.md`). Nesta página: a **r3b sai** (a senha
> provisória vai só por e-mail; sem entrega em mãos, T-05), o **e-mail do TI (29/10) é dependência crítica** do teste de
> 04/11, a **r4 deixa de ser condicional** (P-112: CPF e salário embaralhados, T-01) e o **aceite final é 22/01/2027**
> (Q-T8).

## Resposta curta

- **O desenvolvimento está adiantado.** A entrega 1.0 inteira (b1 a b10) e quatro partes da 1.1 (centros de custo,
  cadastros do RH, gestores por centro de custo e a árvore do organograma) estão prontas e aprovadas no teste.
- **O que falta para 04/11 e 05/11 cabe com folga** nas horas disponíveis, mesmo no caso máximo.
- **O risco continua nas decisões e entregas de terceiros**, não nas horas. Elas definem se os testes acontecem com dados
  reais e se o teste de 09/11 terá a aprovação de gestores (Central) e a emenda de feriados.
- **Recomendação:** manter as datas (04/11, 05/11, 09/11 e 12/11). A regra de 16/10 continua valendo: se uma dependência
  não chegar até a data, o teste daquela data acontece com dados fictícios, sem mover o aceite.

## 1. Horas reais × estimadas

**Como as horas reais foram medidas.** Não há apontamento de horas no projeto. A medida abaixo vem do horário dos
registros de trabalho (commits) de cada dia; intervalos de mais de 1h30 contam como pausa. É um **piso**, porque não
conta o tempo antes do primeiro registro de cada período nem o tempo de teste no navegador. **O Bruno completa a coluna
"Horas apontadas" antes da reunião.**

| Parte | Estimado em 16/10 (cenário principal) | Medido pelos registros (piso) | Horas apontadas pelo Bruno |
|---|---|---|---|
| Entrega 1.0: b1 a b10 (15 e 16/10) | 29 – 56 h | **11,2 h** | |
| 1.1-A Centros de custo (17/10) | 3,7 – 7,3 h | **5,3 h** (A a D juntas, 17 e 18/10) | |
| 1.1-B Cadastros do RH, etiquetas, feriados, tipos de efeito (17/10) | 5,2 – 10,2 h | (incluída acima) | |
| 1.1-C Gestor por centro de custo, com os ajustes da B (18/10) | 2,9 – 5,9 h | (incluída acima) | |
| 1.1-D Organograma, com os ajustes da C (18/10) | 5,1 – 10,3 h | (incluída acima) | |
| **Total entregue** | **45,9 – 89,7 h** | **16,5 h** | |

**Leitura.** Pelo piso, o entregue custou cerca de **um quinto a um terço** do estimado no cenário principal. Mesmo que
as horas apontadas sejam o dobro do piso, o ritmo ficou dentro do caso mínimo.

**O fator da estimativa não muda.** O cenário principal continua sendo "ritmo observado × 2" (escala × 0,183). O que
falta é mais difícil que o que foi feito: depende de decisões abertas, de dados reais, da máquina e do e-mail do TI e da
Central de aprovações. Recalibrar o fator para baixo agora daria uma folga que pode não existir.

## 2. O que falta, por data de teste

Horas no cenário principal (escala × 0,183). "Condicional" = só entra se a decisão pedir.

### Teste da Meire (DP) — 04/11

| # | O que falta | Horas | Depende de |
|---|---|---|---|
| r1 | Dois ajustes pequenos do teste do organograma (cores da legenda e texto do pedido do nível de corte) | 0,5 – 1 | — |
| r2 | Instalar a homologação na máquina do TI e conferir item a item (o roteiro já existe) | 1,5 – 2,9 | **Máquina do TI até 27/10** |
| r3 | Ligar o envio de e-mail ao serviço do TI (hoje os e-mails ficam numa caixa de teste) | 1,5 – 2,9 | **Serviço de e-mail do TI até 29/10** |
| r3b | ~~Plano B sem e-mail~~ — **retirada em 19/10** (T-05: a senha provisória vai só por e-mail; o reenvio do e-mail fica na tela Usuários, Q-T7) | — | — |
| r4 | *Condicional:* trocar nomes e CPFs na carga, se o teste for com dados embaralhados | 1,5 – 2,9 | **P-112 até 27/10** |
| | **Subtotal** | **4,2 – 8,3 h** (com r4: 5,7 – 11,2 h) | |

### Teste da Ivonilda (RH) — 05/11

| # | O que falta | Horas | Depende de |
|---|---|---|---|
| r5 | Cargos e salários (02), sem vaga e reposição | 2,2 – 4,4 | **P-115 até 24/10**; sem resposta, começa em 24/10 com a assunção "um cargo por linha, nível opcional, sem regra" |
| r6 | Ligar a cópia dos centros de custo ao Vértice de verdade (hoje usa um simulador) | 1,5 – 2,9 | **API da Alessandra (D26) até 23/10** |
| r7 | *Condicional:* faixas salariais (48) e a comparação de salário no eSocial | 1,5 – 2,9 | Valores iniciais das faixas (D55) até 30/10; campos ainda [PROPOSTA] |
| | **Subtotal** | **3,7 – 7,3 h** (com r7: 5,2 – 10,2 h) | |

### Teste dos gestores e da Diretoria — 09/11

| # | O que falta | Horas | Depende de |
|---|---|---|---|
| r8 | Central de aprovações e matriz de aprovadores (32): aprovar, questionar, revisar, reprovar, prazos | 5,9 – 10,2 | **Central única (D40)** e **aprovador padrão (P-78)** |
| r9 | Emenda de feriados (45): campanha, formulário por gestor, totais, resumo | 5,9 – 10,2 | r8; canal de divulgação (D49) até 30/10 |
| r10 | Procuração de gestor (47) | 2,9 – 5,9 | **Regras da procuração do Vértice (D50)** até 30/10 |
| r11 | Hierarquia real no organograma, no lugar da fictícia | 1,5 – 2,9 | **P-78** (superior imediato × gestor do centro de custo) |
| | **Subtotal** | **16,2 – 29,2 h** | |

## 3. Horas disponíveis × o que falta

Bruno, 30 h/semana (6 h por dia útil), a partir de 19/10 (segunda), sem o feriado de 02/11.

| Precisa estar pronto até | Dias úteis desde 19/10 | Horas disponíveis | O que falta (acumulado, mínimo – máximo, com os condicionais) | Cabe? |
|---|---|---|---|---|
| 03/11 (véspera do teste da Meire) | 11 | 66 h | 4,2 – 11,2 h | **Sim, com folga** |
| 04/11 (véspera do teste da Ivonilda) | 12 | 72 h | 7,9 – 21,4 h | **Sim, com folga** |
| 06/11 (véspera do teste de 09/11) | 14 | 84 h | 24,1 – 50,6 h | **Sim** |
| 11/11 (véspera do aceite; inclui corrigir o que os testes apontarem) | 17 | 102 h | 24,1 – 50,6 h + correções | **Sim, com cerca de 50 h para correções** |

Em 16/10, a conta era 65 – 124 h para a Onda 1 contra 114 h disponíveis, ou seja, apertada no caso máximo. Agora o caso
máximo do que falta (51 h) é cerca da metade das horas que restam.

## 4. Riscos

| Risco | O que acontece se não vier | Precisa chegar até | Responsável |
|---|---|---|---|
| **P-112** — teste de 04/11 com dados reais ou embaralhados | Sem resposta, nenhum dado real é carregado: o teste da Meire acontece com dados fictícios | **27/10** | Tadeu |
| **Retenção dos dados da IA** (completa o registro LGPD) | Sem ela, nenhum dado real entra, mesmo com a P-112 respondida | **27/10** | Tadeu (encarregado) |
| **TI** — máquina da homologação | Sem ela, não há onde rodar com dados reais (rodar no computador do Bruno não é recomendado): os testes de 04/11 e 05/11 acontecem com dados fictícios | **27/10** | TI |
| **TI** — serviço de e-mail | Sem ele, criar usuário pela tela responde "indisponível" (de propósito) e ninguém recebe o link e a senha provisória. **Sem o plano B (r3b), o teste de 04/11 não começa:** a Meire e a pessoa do RH não conseguem entrar. Com o plano B, o Bruno cria os acessos no servidor, entrega as senhas provisórias em mãos (nunca por chat ou WhatsApp), a troca no 1º acesso continua obrigatória e o "Esqueci a senha" não é testado | **29/10** (decidir o plano B até 27/10, para dar tempo de fazer o r3b) | TI; P-130: Bruno e Tadeu |
| **P-115** — nível Júnior/Pleno/Sênior no cadastro de cargos | Sem resposta, Cargos e salários começa em 24/10 com a assunção "um cargo por linha, nível opcional, sem regra"; se a resposta vier diferente depois, há retrabalho de 1 a 3 h | **24/10** | Tadeu, com o RH |
| **P-78** — quem é o aprovador padrão e de onde vem a hierarquia | Sem resposta, o organograma de 09/11 mostra a estrutura de demonstração, e a Central de aprovações não tem como montar a matriz de aprovadores: a parte de aprovação do teste de 09/11 fica para o reteste de 10 e 11/11 ou depois do aceite | **30/10** | Tadeu |
| **D26** — API dos centros de custo da Alessandra | Sem ela, o teste de 05/11 usa o simulador com centros de custo de teste | **23/10** | Alessandra |
| **D40, D49, D50** — Central única, canal da emenda, regras da procuração | Sem elas, a emenda e a procuração do teste de 09/11 vão para o reteste | **30/10** | Tadeu, Bruno e Priscila, Alessandra |
| **Gestores da área piloto (D48)** | Sem eles, o teste de 05/11 usa gestores de teste | **30/10** | Ivonilda |

## 5. Pedidos para a reunião de 23/10

1. **Tadeu:** responder a P-112 e a retenção dos dados até 27/10, e a P-78 até 30/10.
2. **TI:** confirmar a máquina da homologação até 27/10 e o serviço de e-mail até 29/10. Se o e-mail não tiver data firme, decidir a P-130 até 27/10 para o plano B ficar pronto antes de 04/11.
3. **Alessandra:** confirmar a API dos centros de custo (D26) em 23/10.
4. **RH:** responder a P-115 até 24/10, ou confirmar que o Bruno começa com a assunção.
5. **Decisão:** se a P-78 não vier até 30/10, aceitar que a parte de aprovação (Central, emenda e procuração) do teste de
   09/11 vá para o reteste de 10 e 11/11, sem mover o aceite do que já foi construído.
