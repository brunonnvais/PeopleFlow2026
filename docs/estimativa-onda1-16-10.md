# PeopleFlow — Estimativa da Onda 1 (resposta para 16/10/2026)

*15/10/2026 · do Bruno para o Antonio Tadeu, com cópia para a Priscila · base: Especificação Funcional v2.4 (D46, D51
a D58).* Este documento responde ao pedido "confirmar até 16/10 que o pacote da Onda 1 cabe sem mover os aceites, com
a estimativa de horas".

## Atualização de 16/10 (reunião do projeto; `decisoes-em-aberto.md`, seção H)

**Datas.** O aceite em **12/11** fica confirmado (já era a data da v2.4). Testes:

| Teste | Data | Devolução em até 3 dias úteis | Correção possível antes do aceite |
|---|---|---|---|
| DP (Meire) | 04/11 | até **09/11** | sim (10 e 11/11) |
| RH (Ivonilda) | 05/11 | até **10/11** | sim (10 e 11/11) |
| Gestores e Diretoria | 09/11 | até **12/11** | **só o que chegar até 11/11** |

O que o grupo de 09/11 devolver em 12/11 **não tem como ser corrigido antes do aceite** (P-117: reteste depois do
aceite, melhoria, ou devolução em 1 dia útil). As horas disponíveis não mudam: 114 h até 11/11.

**Escopo.** Nada da reunião entra na conta da Onda 1 sem decisão:

| Decisão | Efeito nas horas (cenário principal) | Situação |
|---|---|---|
| Organograma com nome até coordenador (R-03) | Nenhum: já é o item c2 | — |
| Centro de custo inativo não aparece (R-05) | Nenhum: cabe na fatia CC3 | — |
| Aprovação da vaga e regras de reposição (R-04) | **Se** entrarem na 1.1: M da escala, **+1,5 a 2,9 h**, e dependem da Central (c11) | P-113 a P-116 |
| Embaralhar dados na carga (P-112) | **Se** escolhido: M da escala, **+1,5 a 2,9 h** | P-112 |
| VA/VT × cobrança do fornecedor (R-06) | Fora da Onda 1 (entrega 1.2) | P-119 |
| Feriado simulado (R-08) | Fora da Onda 1 (testes da Onda 2); é dado de teste | — |

**Com os dois "se" no caso máximo**, a Onda 1 vai de 65–124 h para **68–130 h** contra 114 h disponíveis. No máximo,
faltam cerca de **16 h** no aceite (antes eram 10 h); a saída continua sendo a da seção 3.

**Dependência nova:**

| Dependência | Responsável | Precisa chegar até | Para qual teste |
|---|---|---|---|
| Resposta da P-112 (dado real ou embaralhado) | Tadeu | **27/10**, junto com a retenção | 04/11 |

Sem a resposta, **nenhum dado real é carregado** e o teste de 04/11 acontece com dados fictícios (regra da seção
"Resposta curta").

## Resposta curta

**O desenvolvimento cabe; o risco está nas dependências de terceiros.**

- Pelo ritmo real das primeiras semanas, com margem de segurança dobrada, a **entrega 1.0 com dados reais** pede de
  **29 a 56 horas** e há **78 horas** até a véspera do teste da Meire (04/11): **cabe**.
- A **Onda 1 completa** (1.0 e 1.1) pede de **65 a 124 horas** e há **114 horas** até a véspera do aceite (12/11):
  **cabe no caso mínimo e fica apertada no máximo** (no máximo, faltariam cerca de 10 horas no aceite e 28 horas na
  véspera do teste dos gestores, em 09/11).
- **Recomendação: manter as datas, condicionadas às dependências abaixo**, e refazer esta conta em **23/10** com as horas
  reais da semana de 15 a 22/10.
- **Regra:** se uma dependência não chegar até a data indicada, o teste daquela data acontece **com dados fictícios**
  (como prevê a própria v2.4, Seção 11), **sem mover o aceite do que foi construído**.

### Dependências de terceiros — o que precisa chegar, e até quando

| Dependência | Responsável | Prazo proposto hoje | **Precisa chegar até** | Para qual teste |
|---|---|---|---|---|
| API de centros de custo testada e cadastro completo no Vértice (D26) | Alessandra | 23/10 | **23/10** (sem folga) | 05/11 (Ivonilda) e 09/11 (gestores) |
| Retenção dos dados da IA (completa o registro LGPD) | Tadeu (encarregado) | sem data | **27/10** | 04/11 (dados reais) |
| Máquina ou servidor para a homologação com dados reais | TI | — | **27/10** | 04/11 |
| Serviço de e-mail (link, senha provisória, "esqueci a senha") | TI | 30/10 | **29/10** | 04/11 (login dos usuários) |
| Arquivo dos colaboradores convertido do PDF do Alterdata | DP (Meire); Tadeu aprova o uso da IA | 30/10 | **29/10** | 04/11 (carga) |
| Membros do grupo "ver salário" | Tadeu | 30/10 | **30/10** | 04/11 |
| Gestores dos centros de custo da área piloto (D48) | Ivonilda | 04/11 | **30/10** | 05/11 e 09/11 |
| Valores iniciais das faixas salariais, do calendário e dos tipos de efeito (Jurídico valida os tipos) | RH, com o DP | 30/10 | **30/10** | 05/11 |
| Canal de divulgação do resumo da emenda (D49) | Tadeu, com o AAV | antes de 09/11 | **30/10** | 09/11 |
| Regras da procuração do Vértice (D50) | Bruno e Priscila, com a Alessandra | a definir | **30/10** | 09/11 |

"Precisa chegar até" = véspera do teste menos os dias úteis para integrar e testar no sistema (3 a 8 dias, conforme o
item). Três prazos propostos hoje chegam depois do necessário: o e-mail do TI (30/10 → 29/10), o arquivo convertido
(30/10 → 29/10) e os gestores da área piloto (04/11 → 30/10). A retenção ainda não tem data.

## 1. Premissas

| Premissa | Valor |
|---|---|
| Quem desenvolve | Bruno, com apoio de IA, **30 h/semana** (6 h por dia útil). Reforço: ainda não definido; o cálculo é feito sem reforço |
| Horas reais de 08/10 a 13/10 (3 dias úteis: 08, 09 e 13/10; 12/10 foi feriado) | **15 h** |
| Início | 15/10/2026 (quinta) |
| Dias úteis até a véspera de cada data (seg. a sex., sem o feriado de 02/11) | até 03/11 (teste da Meire em 04/11): **13** · até 04/11 (teste da Ivonilda em 05/11): **14** · até 06/11 (teste dos gestores e do AAV em 09/11): **16** · até 11/11 (aceite em 12/11): **19** |
| Horas disponíveis = dias úteis × 6 h | **78 h** · **84 h** · **96 h** · **114 h** |
| O que as horas incluem | Construção com IA, testes automatizados, revisão, teste no navegador (QA) e uma rodada de correção por item |
| O que as horas **não** incluem | Horas dos pilotos, trabalho do TI, da Alessandra e do Jurídico, outras demandas do Bruno, treinamento |

**Como os três cenários são calculados**

| Cenário | Cálculo | Por quê |
|---|---|---|
| **Escala (conservador)** | Cada item recebe um tamanho: P = 4–8 h, M = 8–16 h, G = 16–32 h, GG = 32–56 h | Referência de tamanho sem considerar o ritmo com IA |
| **Ritmo observado** | Escala × **0,0915** (fator = 15 h reais ÷ 164 h que a escala daria para o que foi entregue de 08 a 13/10) | De 08 a 13/10 foram entregues, em 15 horas: fundação com login, listas padrão, cadastro, histórico de alterações, perfis de acesso, conferência da planilha e checagem do eSocial — 112 a 216 h pela escala (meio da faixa: 164 h) |
| **Ritmo observado com margem ×2 (principal)** | Ritmo observado × 2 | O que falta é mais lento que telas com dados fictícios: **dados reais**, **LGPD**, **envio de e-mail**, **testes dos pilotos** e **mais rodadas de QA** |

## 2. Item a item (horas da escala; os outros cenários aplicam o fator)

### (a) Já pronto na main (dados fictícios) — só ajustar
| # | O que é | Tam. | Horas | Dependência externa | Risco |
|---|---|---|---|---|---|
| a1 | Login próprio, fundação, testes automáticos e verificação de segurança | — | 0 – 2 | — | Baixo |
| a2 | Listas padrão (busca, filtros, ordenação, planilha) | — | 0 – 2 | — | Baixo |
| a3 | Cadastro de colaboradores (cadastrar, corrigir, desligar) | — | 0 – 2 (os campos novos estão no b2) | — | Baixo |
| a4 | Histórico de alterações | — | 2 – 4 (mostrar os campos novos) | — | Baixo |
| a5 | Perfis de acesso com a matriz de permissões | — | 0 – 1 (a mudança para grupos está no b6) | — | Baixo |
| a6 | Conferência da planilha da carga (sem gravar) | — | 0 – 1 (o restante está no b3/b4) | — | Baixo |
| a7 | Checagem do eSocial só leitura | — | 0 – 0 (ajustes no b8/b9) | — | Baixo |
| | **Subtotal (a)** | | **4 – 12 h** | | |

### (b) Falta na entrega 1.0 para o teste de 04/11 com dados reais
| # | O que é | Tam. | Horas | Dependência externa | Risco |
|---|---|---|---|---|---|
| b1 | **Dupla checagem com fila de aprovação** (D51): toda alteração fica pendente até ser aprovada; o gestor aprova o que é da gestão (desligamento, cargo, centro de custo), o RH aprova o resto; sem gestor no centro de custo, o RH aprova; quem gera não aprova. É a primeira versão da Central de Interações própria, reaproveitada na 1.1 | GG | 32 – 56 | Aprovador padrão em conflito na v2.4 (seção 5); gestores por centro de custo só na 1.1 (até lá, o RH aprova) | **Alto**: é a base de toda gravação real |
| b2 | **Cadastro com os campos da folha**: CPF (restrito), código da empresa, nome, centro de custo, departamento e turno; chave CPF + empresa; ajustes nas telas, listas, planilha e histórico | G | 16 – 32 | — | Médio: muda a chave do cadastro |
| b3 | **Importador lendo Excel** direto (escolha da biblioteca registrada como decisão técnica, com limites de tamanho e de segurança do arquivo) | M | 8 – 16 | — | Médio |
| b4 | **Carga dos colaboradores**: tudo ou nada; conferência humana de 20% sorteada por empresa, linha a linha contra o PDF, com registro de quem conferiu; aprovação cruzada (Meire gera, Ivonilda aprova, e o contrário); gravação com "Carga inicial" na trilha; reenviar não duplica | G+ | 24 – 48 | Arquivo convertido pelo DP; registro LGPD completo (retenção) | **Alto**: primeira gravação de dado real |
| b5 | **Gestão de usuários**: o TI cria o login (e-mail corporativo); e-mail com link e senha provisória; troca no 1º acesso; "esqueci a senha"; senha forte; troca a cada 90 dias; login ligado ao cadastro | GG | 32 – 56 | **Serviço de e-mail do TI** | **Alto**: sem o e-mail, ninguém entra |
| b6 | **Grupos de usuários**: perfis passam a se chamar grupos; sai COLABORADOR; entram DIRETORIA e Gestor de área; permissão "ver salário" dada a grupos; ADMIN sem salário; troca de membros dos grupos de salário passa pela dupla checagem | G | 16 – 32 | Membros do grupo de salário; quem aprova a inclusão do Gestor de área (proposta: AAV) | Médio |
| b7 | **Mínimo de LGPD** (D56): base legal registrada por tipo de dado, sigilo por grupo (CPF e salário), trilha de quem acessou dado sensível | M | 8 – 16 | **Retenção dos dados** (em aberto, C9) | **Alto**: sem ele não entra dado real |
| b8 | **eSocial com a chave CPF + empresa** | P | 4 – 8 | — | Baixo |
| b9 | **Leitor de arquivo real do eSocial** (o atual só aceita arquivos de teste): biblioteca aprovada, proteções de segurança, versão do leiaute | M | 8 – 16 | Versão do leiaute e assinatura (P-29) | Médio |
| b10 | **Homologação na rede local já com dados reais**: endereço próprio, conexão segura, acesso só na rede interna, faixa de aviso, senha própria, cópia de segurança e controle de acesso | M | 8 – 16 | **Máquina/servidor do TI** (rodar dados reais no computador do Bruno não é recomendado) | **Alto** |
| | **Subtotal (b)** | | **156 – 296 h** | | |

### (c) Entrega 1.1 para os testes de 05/11 (Ivonilda) e 09/11 (gestores e Diretoria)

*16/10: o teste de 09/11 passou a ser de "gestores e Diretoria" (reunião, R-01); a v2.4 diz "gestores e AAV" (P-117).*
| # | O que é | Tam. | Horas | Dependência externa | Teste |
|---|---|---|---|---|---|
| c1 | Cópia dos centros de custo do Vértice (03), só leitura, atualizada pela API | G | 16 – 32 | **API da Alessandra (D26)** | 05/11 |
| c3 | Cargos e salários (02), com sigilo por "ver salário" | G | 16 – 32 | Média de mercado (D3) preenchida à mão | 05/11 |
| c4 | Gestor por centro de custo e vínculo das pessoas (42) | G | 16 – 32 | Gestores da área piloto | 05/11 |
| c5 | Calendário de feriados e dias emendados (43) | M | 8 – 16 | Valores iniciais (RH) | 05/11 |
| c6 | Tipos de efeito da emenda (44) | P | 4 – 8 | Jurídico valida os valores | 05/11 |
| c8 | Etiquetas de regime (46), ligadas ao cadastro e aos filtros | M | 8 – 16 | — | 05/11 |
| c10 | Faixas salariais (48) e a comparação de salário no eSocial | M | 8 – 16 | Valores iniciais das faixas (RH); depende de c3 | 05/11 |
| c12 | Parametrização pelo RH (36): a tela comum dos cadastros c5, c6, c8 e c10 | M | 8 – 16 | — | 05/11 |
| c2 | Posições e **organograma gráfico em cascata** (01): abrir e fechar, nome até a liderança, quantidades, atalho para o colaborador, cores e etiquetas | GG | 32 – 56 | c1 | 09/11 |
| c7 | **Emenda de feriados** (45): campanha, formulário por gestor, totais, aprovação gestor → RH → diretor, resumo | GG | 32 – 56 | Central (c11); canal de divulgação (D49) | 09/11 |
| c9 | Procuração de gestor (47) e conceder procuração (33) | G | 16 – 32 | **Regras da procuração do Vértice (D50)**; 33 × 47 (seção 5) | 09/11 |
| c11 | **Central de Interações e matriz de aprovadores** (32): aprovar, questionar, revisar, reprovar, prazos e escalonamento | GG | 32 – 56 | Central única (D40); aprovador padrão (seção 5) | 09/11 |
| | **Subtotal (c)** | | **196 – 368 h** (05/11: 84 – 168 h · 09/11: 112 – 200 h) | | |

## 3. Totais nos três cenários (horas, mínimo – máximo)

| Bloco | Precisa estar pronto até | Escala (conservador) | Ritmo observado (×0,0915) | **Ritmo com margem ×2 (principal)** | Horas disponíveis (acumuladas) | Cabe no principal? |
|---|---|---|---|---|---|---|
| Entrega 1.0 com dados reais (a + b) | 03/11 (teste da Meire em 04/11) | 160 – 308 | 15 – 28 | **29 – 56** | 78 | **Sim** |
| Até o teste da Ivonilda: 1.0 + parte da 1.1 de 05/11 | 04/11 (teste em 05/11) | 244 – 476 | 22 – 44 | **45 – 87** | 84 | **Sim no mínimo; no máximo faltam 3 h** |
| Até o teste dos gestores: Onda 1 inteira construída | 06/11 (teste em 09/11) | 356 – 676 | 33 – 62 | **65 – 124** | 96 | **Sim no mínimo; no máximo faltam 28 h** |
| Onda 1 completa, com a correção dos testes | 11/11 (aceite em 12/11) | 356 – 676 | 33 – 62 | **65 – 124** | 114 | **Sim no mínimo; no máximo faltam 10 h** |

**Data em que cada bloco fica pronto no cenário principal** (30 h/semana, a partir de 15/10):

| Bloco | Caso mínimo | Caso máximo | Data necessária |
|---|---|---|---|
| Entrega 1.0 com dados reais | 21/10 | 28/10 | 03/11 |
| 1.0 + parte da 1.1 do teste de 05/11 | 26/10 | 05/11 | 04/11 |
| Onda 1 inteira | 29/10 | 13/11 | 06/11 (teste) / 11/11 (aceite) |

**Para comparação, no cenário conservador** (escala, sem o ritmo observado): a 1.0 ficaria pronta entre 24/11 e 30/12, e a
Onda 1 entre 12/01 e 26/03/2027 — por isso a calibração em 23/10 é importante.

**Se o caso máximo se confirmar**, faltam cerca de **28 horas até 06/11** para o teste dos gestores (09/11). As saídas
são: **reforço de cerca de 9 h/semana** de outra pessoa até 06/11 (28 h em 16 dias úteis), ou levar para o reteste de
10 e 11/11 a parte do teste de 09/11 que não ficar pronta (procuração e emenda são as candidatas, porque dependem de
regras ainda em aberto — D49 e D50).

## 4. O que depende do desenvolvimento e o que depende de terceiros, data a data

| Teste | Depende do desenvolvimento | Depende de terceiros (tabela da resposta curta) |
|---|---|---|
| **04/11 — Meire** (1.0 com dados reais) | a1 a a7, b1 a b10 | Retenção LGPD (27/10), servidor do TI (27/10), e-mail do TI (29/10), arquivo convertido pelo DP (29/10), membros do grupo de salário (30/10) |
| **05/11 — Ivonilda** (estrutura e cadastros) | c1, c3, c4, c5, c6, c8, c10, c12 | API da Alessandra (23/10), gestores da área piloto (30/10), valores de faixas, calendário e tipos de efeito (30/10) |
| **09/11 — gestores e Diretoria** (organograma, primeira aprovação, emenda) | c2, c7, c9, c11 | Canal de divulgação da emenda (30/10), regras da procuração do Vértice (30/10) |
| **12/11 — aceite** | Correção do que os testes apontarem (10 e 11/11) | Nada novo |

**Regra:** se uma dependência não chegar até a data, **o teste daquela data acontece com dados fictícios** (v2.4,
Seção 11), **sem mover o aceite do que foi construído**. O que depende só do desenvolvimento segue no calendário.

## 5. Regra de escolha aplicada e recomendação

| Situação no cenário principal | Recomendação | Aplicada aos números |
|---|---|---|
| A Onda 1 completa cabe até 11/11 e as dependências chegam nas datas | Manter as datas | **Cabe no caso mínimo; no máximo faltam 10 h no aceite e 28 h antes de 09/11** |
| A 1.0 cabe até 03/11, mas a 1.1 não cabe até 06/11 | A: cortar da Onda 1 só o que não couber na 1.1 | Só no caso máximo, e o que sobra é pequeno |
| A 1.0 não cabe até 03/11 e o reforço necessário é possível | C: reforçar | Não se aplica: a 1.0 cabe com folga (29 – 56 h contra 78 h) |
| A 1.0 não cabe até 03/11 e o reforço necessário não é possível | B: mover as datas | Não se aplica |

**Recomendação: manter as datas (04/11, 05/11, 09/11 e 12/11), condicionadas às dependências de terceiros**, e:
- em **23/10**, refazer esta conta com as horas reais da semana de 15 a 22/10;
- se o ritmo indicar o caso máximo, decidir entre o reforço de cerca de 9 h/semana até 06/11 ou levar procuração e
  emenda para o reteste de 10 e 11/11;
- se uma dependência não chegar até a data, o teste correspondente acontece com dados fictícios, sem mover o aceite.

As opções de mover datas (B) ou de cortar escopo (A) só voltam à mesa se a reavaliação de 23/10 mostrar um ritmo muito
pior que o observado.

## 6. Precisamos do Tadeu para cumprir as datas
1. **Retenção dos dados (LGPD)** — por quanto tempo guardar o PDF, a planilha convertida e o relatório da carga, e quem
   apaga. Sem isso o registro LGPD fica incompleto e **nenhum dado real entra**. Precisa chegar até **27/10**.
2. **Prazo do TI para o envio de e-mail** — precisa chegar até **29/10** (a proposta atual é 30/10).
3. **Três contradições da v2.4**, para não construirmos duas vezes:
   - **Salário:** a funcionalidade 41 e a D54 dizem "só grupos com a permissão ver salário"; a D39 e a Seção 11 ainda
     dizem "salário só para o perfil DP". Qual vale? (Sugestão: a dos grupos.)
   - **Primeiro aprovador:** a Seção 9.1 diz "o superior imediato, buscado no organograma"; a regra E9 diz "o gestor do
     centro de custo". Qual vale? (Sugestão: o gestor do centro de custo.)
   - **Procuração:** a 33 ("conceder procuração") e a 47 ("procuração de gestor") parecem a mesma coisa. São uma só?
4. **Procuração do Vértice:** quem nos mostra como ela funciona (regras e, se possível, o componente) até **30/10**,
   para a 47 seguir o mesmo conceito (D50).
