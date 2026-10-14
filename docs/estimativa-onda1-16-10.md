# PeopleFlow — Estimativa da Onda 1 (resposta para 16/10/2026)

*14/10/2026 · do Bruno para o Antonio Tadeu, com cópia para a Priscila · base: Especificação Funcional v2.4 (D46, D51
a D58).* Este documento responde ao pedido "confirmar até 16/10 que o pacote da Onda 1 cabe sem mover os aceites, com
a estimativa de horas". Todos os números podem ser refeitos trocando as premissas da seção 1.

**Resposta curta:** com uma pessoa desenvolvendo 30 horas por semana, **o pacote da Onda 1 não cabe até 12/11**, nem
cortando a etapa de estrutura e aprovações. A primeira entrega com dados reais (teste da Meire) cabe, no melhor caso,
no fim de novembro. Abaixo, a conta e três opções.

## 1. Premissas (ajuste aqui e refaça a conta)

| Premissa | Valor usado | Para preencher |
|---|---|---|
| Quem desenvolve | Bruno, com apoio de IA | Bruno: ___ h/semana · Priscila: ___ h/semana · outros: ___ |
| Horas por semana (exemplo do cálculo) | **1 pessoa, 30 h/semana = 6 h por dia útil** | |
| Início | 15/10/2026 (quinta) | |
| Dias úteis até a véspera de cada data (seg. a sex., sem o feriado de 02/11) | até 03/11 (teste da Meire em 04/11): **13** · até 04/11 (teste da Ivonilda em 05/11): **14** · até 06/11 (teste dos gestores e do AAV em 09/11): **16** · até 11/11 (aceite em 12/11): **19** | |
| Horas disponíveis = dias úteis × horas por dia | **78 h** até 04/11 · **84 h** até 05/11 · **96 h** até 09/11 · **114 h** até 12/11 | |
| O que as horas incluem | Construção com IA, testes automatizados, revisão, teste no navegador (QA) e uma rodada de correção por item | |
| O que as horas **não** incluem | Horas dos pilotos (Meire, Ivonilda), trabalho do TI, da Alessandra e do Jurídico, outras demandas do Bruno, treinamento | |

**Escala de tamanho (a base de todas as horas da seção 2).** Cada item recebeu um tamanho; as horas do tamanho são a
premissa que você ajusta:

| Tamanho | Horas (mínimo – máximo) | Exemplo do que já foi feito com esse tamanho |
|---|---|---|
| P | 4 – 8 | Ajuste pequeno numa tela ou regra existente |
| M | 8 – 16 | Checagem do eSocial só leitura (o núcleo já existia; faltavam tela, envio e testes) |
| G | 16 – 32 | Cadastro de colaboradores (telas, envio, regras e duas rodadas de QA) |
| GG | 32 – 56 | Fundação técnica com login próprio |

**Calibração pelo ritmo real (recomendado fazer antes de enviar).** Entre 07/10 e 13/10 (5 dias úteis) foram
entregues, com dados fictícios: fundação e login, listas padrão, cadastro, histórico de alterações, perfis de acesso,
conferência da planilha e checagem do eSocial. Pela escala acima, isso soma **112 a 216 h** (meio da faixa: 164 h).
As horas que o Bruno de fato dedicou nessa semana não foram registradas. **Fator de calibração = horas reais da
semana ÷ 164.** Exemplos: se foram 30 h, o fator é 0,18; se foram 50 h, é 0,30. Multiplique os totais da seção 3 pelo
fator para ter a versão "pelo ritmo observado". Cuidado ao usar um fator baixo: o trabalho que falta tem dados reais,
LGPD, envio de e-mail, integração com o Vértice e testes dos pilotos, que andam mais devagar do que telas com dados
fictícios.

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
| b1 | **Dupla checagem com fila de aprovação** (D51): toda alteração fica pendente até ser aprovada; o gestor aprova o que é da gestão (desligamento, cargo, centro de custo), o RH aprova o resto; sem gestor no centro de custo, o RH aprova; quem gera não aprova. É a primeira versão da Central de Interações própria, reaproveitada na 1.1 | GG | 32 – 56 | Aprovador padrão em conflito na v2.4 (seção 5); gestores por centro de custo só na 1.1 (até lá, o RH aprova) | **Alto**: é a base de toda gravação real |
| b2 | **Cadastro com os campos da folha**: CPF (restrito), código da empresa, nome, centro de custo, departamento e turno; chave CPF + empresa; ajustes nas telas, listas, planilha e histórico | G | 16 – 32 | — | Médio: muda a chave do cadastro |
| b3 | **Importador lendo Excel** direto (escolha da biblioteca registrada como decisão técnica, com limites de tamanho e de segurança do arquivo) | M | 8 – 16 | — | Médio |
| b4 | **Carga dos colaboradores**: tudo ou nada; conferência humana de 20% sorteada por empresa, linha a linha contra o PDF, com registro de quem conferiu; aprovação cruzada (Meire gera, Ivonilda aprova, e o contrário); gravação com "Carga inicial" na trilha; reenviar não duplica | G+ | 24 – 48 | Arquivo convertido pelo DP; registro LGPD completo (retenção) | **Alto**: primeira gravação de dado real |
| b5 | **Gestão de usuários**: o TI cria o login (e-mail corporativo); e-mail com link e senha provisória; troca no 1º acesso; "esqueci a senha"; senha forte; troca a cada 90 dias; login ligado ao cadastro | GG | 32 – 56 | **Serviço de e-mail do TI** (proposta 30/10) | **Alto**: sem o e-mail, ninguém entra |
| b6 | **Grupos de usuários**: perfis passam a se chamar grupos; sai COLABORADOR; entram DIRETORIA e Gestor de área; permissão "ver salário" dada a grupos; ADMIN sem salário; troca de membros dos grupos de salário passa pela dupla checagem | G | 16 – 32 | Membros do grupo de salário (Tadeu, proposta 30/10); quem aprova a inclusão do Gestor de área (proposta: AAV) | Médio |
| b7 | **Mínimo de LGPD** (D56): base legal registrada por tipo de dado, sigilo por grupo (CPF e salário), trilha de quem acessou dado sensível | M | 8 – 16 | **Retenção dos dados** (em aberto, C9) | **Alto**: sem ele não entra dado real |
| b8 | **eSocial com a chave CPF + empresa** | P | 4 – 8 | — | Baixo |
| b9 | **Leitor de arquivo real do eSocial** (o atual só aceita arquivos de teste): biblioteca aprovada, proteções de segurança, versão do leiaute | M | 8 – 16 | Versão do leiaute e assinatura (P-29) | Médio |
| b10 | **Homologação na rede local já com dados reais**: endereço próprio, conexão segura, acesso só na rede interna, faixa de aviso, senha própria, cópia de segurança e controle de acesso | M | 8 – 16 | **Máquina/servidor do TI** (rodar dados reais no computador do Bruno não é recomendado) | **Alto** |
| | **Subtotal (b)** | | **156 – 296 h** | | |

### (c) Entrega 1.1 para os testes de 05/11 (Ivonilda) e 09/11 (gestores e AAV)
| # | O que é | Tam. | Horas | Dependência externa | Risco |
|---|---|---|---|---|---|
| c1 | Cópia dos centros de custo do Vértice (03), só leitura, atualizada pela API | G | 16 – 32 | **API da Alessandra (D26)**: contrato 16/10, endpoint 23/10 | **Alto**: sem a API não há estrutura |
| c2 | Posições e **organograma gráfico em cascata** (01): abrir e fechar, nome até a liderança, quantidades, atalho para o colaborador, cores e etiquetas | GG | 32 – 56 | c1 | Alto |
| c3 | Cargos e salários (02), com sigilo por "ver salário" | G | 16 – 32 | Média de mercado (D3) preenchida à mão | Médio |
| c4 | Gestor por centro de custo e vínculo das pessoas (42) | G | 16 – 32 | Gestores da área piloto (Ivonilda, até 04/11) | Médio |
| c5 | Calendário de feriados e dias emendados (43) | M | 8 – 16 | Valores iniciais (RH, 30/10) | Baixo |
| c6 | Tipos de efeito da emenda (44) | P | 4 – 8 | Jurídico valida os valores | Baixo |
| c7 | **Emenda de feriados** (45): campanha, formulário por gestor, totais, aprovação gestor → RH → diretor, resumo | GG | 32 – 56 | Central (c11); canal de divulgação (D49) | Alto |
| c8 | Etiquetas de regime (46), ligadas ao cadastro e aos filtros | M | 8 – 16 | — | Baixo |
| c9 | Procuração de gestor (47) e conceder procuração (33) | G | 16 – 32 | **Regras da procuração do Vértice (D50)**; F33 × F47 (seção 5) | Médio |
| c10 | Faixas salariais (48) e a comparação de salário no eSocial | M | 8 – 16 | Valores iniciais (RH, 30/10); depende de c3 | Médio |
| c11 | **Central de Interações e matriz de aprovadores** (32): aprovar, questionar, revisar, reprovar, prazos e escalonamento, por processo e centro de custo | GG | 32 – 56 | Central única (D40, time a definir); aprovador padrão (seção 5) | **Alto** |
| c12 | Parametrização pelo RH (36): a tela comum dos cadastros c5, c6, c8 e c10 | M | 8 – 16 | — | Baixo |
| | **Subtotal (c)** | | **196 – 368 h** | | |

## 3. Totais e comparação com o tempo disponível (1 pessoa, 30 h/semana)

| Bloco | Horas | Precisa estar pronto até | Horas disponíveis | Situação |
|---|---|---|---|---|
| (a) + (b): entrega 1.0 com dados reais | **160 – 308 h** | 03/11 (teste da Meire em 04/11) | **78 h** | Faltam **82 a 230 h** |
| (c): entrega 1.1 | **196 – 368 h** | 04/11 e 06/11 (testes de 05/11 e 09/11) | — (o tempo já foi usado pela 1.0) | Não cabe |
| **Onda 1 completa** | **356 – 676 h** | 11/11 (aceite em 12/11) | **114 h** | Faltam **242 a 562 h** |

Tempo necessário com 1 pessoa a 30 h/semana: **12 a 23 semanas**. Mesmo pelo ritmo observado (seção 1), com fator 0,30
a Onda 1 completa pede cerca de 107 a 203 h, ou seja, **4 a 7 semanas** — ainda além de 12/11 no caso intermediário,
e sempre sujeita às dependências externas da seção 5, que não andam mais rápido com IA.

## 4. Opções para o Tadeu decidir

### Opção A — Manter as datas e cortar escopo
Com 78 h até 03/11, só cabe (e no melhor caso) o núcleo da carga, **com dados fictícios**:
- **04/11 (Meire):** cadastro com os campos novos (b2), importador lendo Excel (b3), carga com conferência de 20% e
  aprovação cruzada (b4) e eSocial com a nova chave (b8) — 52 a 104 h — **testado com dados fictícios**.
- **05/11 e 09/11:** sem teste da 1.1; no máximo os cadastros simples de feriados e tipos de efeito, se sobrar tempo.
- **12/11:** aceite parcial da 1.0.
- **Sai da Onda 1:** dados reais; dupla checagem com fila (b1); gestão de usuários com e-mail (b5); grupos e "ver
  salário" (b6); mínimo de LGPD (b7); leitor de eSocial real (b9); homologação (b10); **toda a entrega 1.1** (c1 a c12).
- **Avaliação:** na prática a Onda 1 não entrega o que foi combinado; o teste com dados reais é impossível porque a
  própria v2.4 (D57) o condiciona às decisões D51 a D56 implementadas.

### Opção B — Manter o escopo e mover as datas
Com 1 pessoa a 30 h/semana:
- **Entrega 1.0 com dados reais pronta entre 24/11 e 30/12** → teste da Meire com dados reais em **25/11** (data alvo,
  pelo mínimo da faixa) e reteste conforme o ritmo real.
- **Entrega 1.1 pronta entre 12/01 e 26/03/2027** → testes da Ivonilda e dos gestores a partir de **13/01/2027** (data
  alvo pelo mínimo da faixa).
- As Ondas 2 e 3 andam junto: os aceites de 10/12 e 26/01 precisam ser refeitos.
- **Avaliação:** entrega tudo o que foi decidido, na ordem certa (primeiro a 1.0 com dados reais, depois a 1.1), mas
  empurra a Fase 1 para 2027.

### Opção C — Reforçar a equipe
Com mais **30 h/semana** de outra pessoa (Priscila ou outro desenvolvedor; total de 60 h/semana):
- **Entrega 1.0 com dados reais pronta entre 04/11 e 23/11** (04/11 só no melhor caso).
- **Entrega 1.1 pronta entre 27/11 e 07/01/2027.**
- Para cumprir 04/11 no meio da faixa (234 h em 13 dias úteis = 90 h/semana) seriam precisos cerca de **+60 h/semana**
  (duas pessoas a mais em tempo integral do projeto), o que não é
  realista: quem entra agora precisa aprender o sistema e as regras, e a Priscila divide o tempo com o Vértice.
- **Avaliação:** encurta o prazo, mas sozinha não garante as datas atuais.

### Recomendação: **Opção B**, com reavaliação em 23/10
- A data de 04/11 com dados reais depende de coisas que não estão nas mãos do desenvolvimento e vencem perto dela: o
  e-mail do TI (30/10), os membros do grupo de salário (30/10), as faixas salariais (30/10), a retenção dos dados (sem
  data), a API de centros de custo (23/10) e os gestores da área piloto (04/11). Se qualquer uma atrasar, o teste cai
  para dados fictícios de qualquer jeito (a própria v2.4 diz isso, Seção 11).
- Cortar escopo (A) não resolve: o teste com dados reais exige justamente a dupla checagem, o acesso, os grupos e a
  LGPD, que são o que mais pesa.
- Reforçar (C) ajuda e pode ser somado à B, mas não substitui a decisão de datas.
- **Proposta prática:** fixar agora o teste da Meire com dados reais em **25/11**, e em **23/10** refazer esta conta com
  as horas reais da primeira semana (calibração da seção 1). Se o ritmo for melhor, a data volta para mais perto de
  04/11; se houver reforço (C), também.

## 5. Precisamos do Tadeu para cumprir qualquer opção
1. **Retenção dos dados (LGPD)** — por quanto tempo guardar o PDF, a planilha convertida e o relatório da carga, e quem
   apaga. Sem isso o registro LGPD fica incompleto e **nenhum dado real entra**, em nenhuma opção. Precisa estar definido
   **antes do teste com dados reais**.
2. **Prazo do TI para o envio de e-mail** (proposta 30/10): sem ele, ninguém recebe login nem recupera a senha.
3. **Três contradições da v2.4**, para não construirmos duas vezes:
   - **Salário:** a funcionalidade 41 e a D54 dizem "só grupos com a permissão ver salário"; a D39 e a Seção 11 ainda
     dizem "salário só para o perfil DP". Qual vale? (Sugestão: a dos grupos.)
   - **Primeiro aprovador:** a Seção 9.1 diz "o superior imediato, buscado no organograma"; a regra E9 diz "o gestor do
     centro de custo". Qual vale? (Sugestão: o gestor do centro de custo.)
   - **Procuração:** a 33 ("conceder procuração") e a 47 ("procuração de gestor") parecem a mesma coisa. São uma só?
4. **Procuração do Vértice:** quem nos mostra como ela funciona (regras e, se possível, o componente), para a 47 seguir
   o mesmo conceito (D50).
