# PeopleFlow — Estimativa da Onda 1 (resposta para 16/10/2026)

*Rascunho de 15/10/2026 · do Bruno para o Antonio Tadeu, com cópia para a Priscila · base: Especificação Funcional
v2.4 (D46, D51 a D58).* **AGUARDANDO OS NÚMEROS DO BRUNO** (horas reais de 08 a 13/10 e horas por semana daqui para a
frente). Os campos marcados com **[preencher]** e as conclusões dependem deles. **Não enviar antes.**

Este documento responde ao pedido "confirmar até 16/10 que o pacote da Onda 1 cabe sem mover os aceites, com a
estimativa de horas".

**Resposta curta:** [preencher depois dos números — sai da seção 3 e da regra da seção 5].

## 1. Premissas

| Premissa | Valor | Observação |
|---|---|---|
| **H_obs** — horas que o Bruno dedicou de 08/10 a 13/10 | **[preencher]** h | Base do cenário principal |
| **H_sem** — horas por semana daqui para a frente | Bruno: **[preencher]** h · Priscila: **[preencher]** h · outros: **[preencher]** h · **total: [preencher] h/semana** | Exemplo usado no cenário conservador: 1 pessoa, 30 h/semana |
| Horas por dia útil | H_sem ÷ 5 | Exemplo: 30 ÷ 5 = 6 h |
| Início | 15/10/2026 (quinta) | |
| Dias úteis até a véspera de cada data (seg. a sex., sem o feriado de 02/11) | até 03/11 (teste da Meire em 04/11): **13** · até 04/11 (teste da Ivonilda em 05/11): **14** · até 06/11 (teste dos gestores e do AAV em 09/11): **16** · até 11/11 (aceite em 12/11): **19** | |
| Horas disponíveis = dias úteis × horas por dia | Com o exemplo de 30 h/semana: **78 h** · **84 h** · **96 h** · **114 h** | Com H_sem: [preencher] |
| O que as horas incluem | Construção com IA, testes automatizados, revisão, teste no navegador (QA) e uma rodada de correção por item | |
| O que as horas **não** incluem | Horas dos pilotos, trabalho do TI, da Alessandra e do Jurídico, outras demandas do Bruno, treinamento | |

**Escala de tamanho (cenário conservador).** Cada item da seção 2 tem um tamanho; as horas do tamanho são premissa
ajustável:

| Tamanho | Horas (mínimo – máximo) | Exemplo do que já foi feito com esse tamanho |
|---|---|---|
| P | 4 – 8 | Ajuste pequeno numa tela ou regra existente |
| M | 8 – 16 | Checagem do eSocial só leitura (o núcleo já existia; faltavam tela, envio e testes) |
| G | 16 – 32 | Cadastro de colaboradores (telas, envio, regras e duas rodadas de QA) |
| GG | 32 – 56 | Fundação técnica com login próprio |

**Calibração pelo ritmo observado (cenário principal).** De **08/10 a 13/10** (3 dias úteis: 08, 09 e 13/10; 12/10 foi
feriado) foram entregues, com dados fictícios: fundação técnica com login, listas padrão, cadastro de colaboradores,
histórico de alterações, perfis de acesso, conferência da planilha e checagem do eSocial. Pela escala, isso soma
**112 a 216 h** (meio da faixa: **164 h**).

- **Fator de calibração = H_obs ÷ 164 = [preencher]**
- Cenário principal = horas da escala × fator.
- Cuidado: o trabalho que falta tem dados reais, LGPD, envio de e-mail, integração com o Vértice e testes dos pilotos,
  que andam mais devagar do que telas com dados fictícios. Se o fator ficar muito baixo, vale arredondar para cima.

## 2. Item a item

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
| b1 | **Dupla checagem com fila de aprovação** (D51): toda alteração fica pendente até ser aprovada; o gestor aprova o que é da gestão (desligamento, cargo, centro de custo), o RH aprova o resto; sem gestor no centro de custo, o RH aprova; quem gera não aprova. É a primeira versão da Central de Interações própria, reaproveitada na 1.1 | GG | 32 – 56 | Aprovador padrão em conflito na v2.4 (seção 6); gestores por centro de custo só na 1.1 (até lá, o RH aprova) | **Alto**: é a base de toda gravação real |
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

### (c) Entrega 1.1 para os testes de 05/11 (Ivonilda) e 09/11 (gestores e AAV)
| # | O que é | Tam. | Horas | Dependência externa | Risco |
|---|---|---|---|---|---|
| c1 | Cópia dos centros de custo do Vértice (03), só leitura, atualizada pela API | G | 16 – 32 | **API da Alessandra (D26)** | **Alto**: sem a API não há estrutura |
| c2 | Posições e **organograma gráfico em cascata** (01): abrir e fechar, nome até a liderança, quantidades, atalho para o colaborador, cores e etiquetas | GG | 32 – 56 | c1 | Alto |
| c3 | Cargos e salários (02), com sigilo por "ver salário" | G | 16 – 32 | Média de mercado (D3) preenchida à mão | Médio |
| c4 | Gestor por centro de custo e vínculo das pessoas (42) | G | 16 – 32 | Gestores da área piloto | Médio |
| c5 | Calendário de feriados e dias emendados (43) | M | 8 – 16 | Valores iniciais (RH) | Baixo |
| c6 | Tipos de efeito da emenda (44) | P | 4 – 8 | Jurídico valida os valores | Baixo |
| c7 | **Emenda de feriados** (45): campanha, formulário por gestor, totais, aprovação gestor → RH → diretor, resumo | GG | 32 – 56 | Central (c11); canal de divulgação (D49) | Alto |
| c8 | Etiquetas de regime (46), ligadas ao cadastro e aos filtros | M | 8 – 16 | — | Baixo |
| c9 | Procuração de gestor (47) e conceder procuração (33) | G | 16 – 32 | **Regras da procuração do Vértice (D50)**; F33 × F47 (seção 6) | Médio |
| c10 | Faixas salariais (48) e a comparação de salário no eSocial | M | 8 – 16 | Valores iniciais das faixas (RH); depende de c3 | Médio |
| c11 | **Central de Interações e matriz de aprovadores** (32): aprovar, questionar, revisar, reprovar, prazos e escalonamento, por processo e centro de custo | GG | 32 – 56 | Central única (D40, time a definir); aprovador padrão (seção 6) | **Alto** |
| c12 | Parametrização pelo RH (36): a tela comum dos cadastros c5, c6, c8 e c10 | M | 8 – 16 | — | Baixo |
| | **Subtotal (c)** | | **196 – 368 h** | | |

## 3. Totais: cenário principal (ritmo observado) × cenário conservador (escala)

| Bloco | Precisa estar pronto até | **Principal** (escala × fator) | **Conservador** (escala) | Horas disponíveis até a data (com H_sem) | Cabe? principal | Cabe? conservador |
|---|---|---|---|---|---|---|
| (a) + (b): entrega 1.0 com dados reais | 03/11 (teste da Meire em 04/11) | [160 × fator] – [308 × fator] h | 160 – 308 h | [13 × H_sem ÷ 5] h (exemplo 30 h/sem: 78 h) | [preencher] | Não (exemplo) |
| (c): entrega 1.1 — parte do teste de 05/11 (c1, c3, c4, c5, c6, c8, c10, c12) | 04/11 | [84 × fator] – [168 × fator] h | 84 – 168 h | [14 × H_sem ÷ 5] h, menos o que a 1.0 usou | [preencher] | Não (exemplo) |
| (c): entrega 1.1 — parte do teste de 09/11 (c2, c7, c9, c11) | 06/11 | [112 × fator] – [200 × fator] h | 112 – 200 h | [16 × H_sem ÷ 5] h, menos o que já foi usado | [preencher] | Não (exemplo) |
| **Onda 1 completa** | 11/11 (aceite em 12/11) | [356 × fator] – [676 × fator] h | 356 – 676 h | [19 × H_sem ÷ 5] h (exemplo: 114 h) | [preencher] | Não (exemplo) |

**Data em que cada bloco fica pronto** (dias úteis = horas ÷ (H_sem ÷ 5), contados a partir de 15/10, sem os feriados
nacionais):

| Bloco | Principal | Conservador, exemplo 30 h/semana | Conservador, exemplo 60 h/semana |
|---|---|---|---|
| Entrega 1.0 com dados reais | [preencher] | 24/11 a 30/12 | 04/11 a 23/11 |
| Entrega 1.1 (depois da 1.0) | [preencher] | 12/01 a 26/03/2027 | 27/11 a 07/01/2027 |

## 4. O que depende do desenvolvimento e o que depende de terceiros, data a data

"Precisa chegar até" = véspera do teste menos os dias úteis para integrar e testar no sistema (indicados em cada
linha). Se chegar depois, aquela parte do teste atrasa ou cai para dados fictícios, **qualquer que seja o ritmo do
desenvolvimento**.

### Teste da Meire em 04/11 (entrega 1.0 com dados reais)
- **Depende do desenvolvimento:** a1 a a7 e b1 a b10.
- **Depende de terceiros:**

| Dependência | Responsável | Prazo proposto hoje | Precisa chegar até | Folga para integrar |
|---|---|---|---|---|
| Serviço de e-mail (link, senha provisória, "esqueci a senha") | TI | 30/10 | **29/10** | 3 dias úteis |
| Máquina ou servidor para a homologação com dados reais | TI | — | **27/10** | 5 dias úteis |
| Retenção dos dados da IA (completa o registro LGPD) | Tadeu (encarregado) | sem data | **27/10** | 5 dias úteis (antes de o DP converter e conferir) |
| Membros do grupo "ver salário" | Tadeu | 30/10 | **30/10** | 1 dia útil (é cadastro) |
| Arquivo dos colaboradores convertido pelo DP | Meire (Tadeu aprova o uso da IA) | 30/10 | **29/10** | 3 dias úteis para carregar, conferir 20% e aprovar |

### Teste da Ivonilda em 05/11 (estrutura e cadastros da 1.1)
- **Depende do desenvolvimento:** c1, c3, c4, c5, c6, c8, c10 e c12.
- **Depende de terceiros:**

| Dependência | Responsável | Prazo proposto hoje | Precisa chegar até | Folga para integrar |
|---|---|---|---|---|
| API de centros de custo testada e cadastro completo no Vértice (D26) | Alessandra | 23/10 | **23/10** | 8 dias úteis (centros de custo, posições e organograma dependem dela) — **sem folga** |
| Gestores dos centros de custo da área piloto (D48) | Ivonilda | 04/11 | **30/10** | 3 dias úteis |
| Valores iniciais das faixas salariais, do calendário e dos tipos de efeito (Jurídico valida os tipos) | RH com o DP | 30/10 | **30/10** | 3 dias úteis |

### Teste dos gestores e do AAV em 09/11 (organograma, primeira aprovação e emenda)
- **Depende do desenvolvimento:** c2, c7, c9 e c11.
- **Depende de terceiros:**

| Dependência | Responsável | Prazo proposto hoje | Precisa chegar até | Folga para integrar |
|---|---|---|---|---|
| Canal de divulgação do resumo da emenda (D49) | Tadeu, com o AAV | antes de 09/11 | **30/10** | 5 dias úteis |
| Regras da procuração do Vértice (D50) | Bruno e Priscila, com a Alessandra | a definir | **30/10** | 5 dias úteis |

### Aceite em 12/11
- **Depende do desenvolvimento:** correção do que os três testes apontarem (10 e 11/11).
- **Depende de terceiros:** nada novo.

## 5. Opções e como escolher

Os números de cada opção saem da seção 3 com H_obs e H_sem preenchidos. Os valores entre parênteses são do cenário
conservador com 30 h/semana, só como referência.

- **A) Manter as datas e cortar escopo.** Entra até cada data o que cabe nas horas disponíveis, na ordem: b2, b3, b4,
  b8 (núcleo da carga), depois b7, b6, b1, b5, b10, b9; e na 1.1, c12, c5, c6, c8, c10, c4, c1, c3, c2, c11, c9, c7.
  O que não couber sai da Onda 1. **Dados reais em 04/11 só se b1, b5, b6, b7 e b10 couberem** (a v2.4, D57, condiciona
  o teste com dados reais às decisões D51 a D56). [Lista do que sai: preencher.] (Conservador: só b2, b3, b4 e b8, com
  dados fictícios; sai todo o resto, inclusive a 1.1 inteira.)
- **B) Manter o escopo e mover as datas.** Novas datas = a data em que cada bloco fica pronto (seção 3) mais os dias de
  teste e correção. [Datas: preencher.] (Conservador: Meire com dados reais em 25/11; Ivonilda e gestores a partir de
  13/01/2027.)
- **C) Reforçar a equipe.** Horas a mais por semana = (horas do bloco − horas disponíveis) ÷ semanas até a data.
  [Horas e de quem: preencher.] (Conservador: +60 h/semana para a 1.0 em 04/11, o que não é realista; com +30 h/semana,
  1.0 entre 04/11 e 23/11.)

**Regra de escolha (a recomendação sai dos números):**

| Situação no cenário principal | Recomendação |
|---|---|
| A Onda 1 completa cabe até 11/11 **e** as dependências da seção 4 chegam nas datas "precisa chegar até" | **Manter as datas** (nenhuma opção é necessária) |
| A entrega 1.0 cabe até 03/11, mas a 1.1 não cabe até 06/11 | **A**, cortando da Onda 1 só o que não cabe na 1.1 (testar a 1.0 com dados reais em 04/11) |
| A entrega 1.0 não cabe até 03/11, e o reforço necessário (C) é de até [preencher: horas que a Priscila ou outra pessoa podem dar] h/semana | **C** |
| A entrega 1.0 não cabe até 03/11, e o reforço necessário passa disso | **B**, com as datas da seção 3 |
| Qualquer dependência da seção 4 sem data ou atrasada | Aquela parte cai para dados fictícios ou muda de data, **em qualquer opção** |

**Recomendação:** [preencher depois dos números, aplicando a regra acima].

## 6. Precisamos do Tadeu para cumprir qualquer opção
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
