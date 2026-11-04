# Plano de impacto — decisões do Tadeu de 19/10/2026

> **Correções posteriores (Bruno, AA-9 em 28/10 e AF-1 em 04/11):** a Diretoria é o **Antonio Augusto** (dono da empresa);
> o gestor da área piloto é definido pela Ivonilda (D48). O texto abaixo é de 19/10.

*19/10/2026 · do Bruno (com o Claude) · para aprovação do Bruno antes de qualquer código.* Origem: "Tadeu, documento de
decisões 19/10" (registro em `decisoes-em-aberto.md`, seção I, T-01 a T-15). Horas no cenário principal da estimativa
(escala × 0,183: P 0,7–1,5 h · M 1,5–2,9 h · G 2,9–5,9 h · GG 5,9–10,2 h).

## Resposta curta

- **O que precisa estar pronto até 04/11 cresce:** embaralhamento (P-112), cadastro iniciado pelo RH, e-mail do TI com
  reenvio, retenção para sempre e o DE → PARA. O DE → PARA sobe na fila, porque a carga de 04/11 traz o código do Alterdata.
- **Os 3 fluxos de mudança de salário** são a maior peça nova (G a GG). Dependem da confirmação da P-132 e da validação
  da Priscila. **Recomendo deixar para depois do aceite**, salvo se a Priscila validar até 28/10.
- **Cabe nas horas:** até 06/11, de 33 a 64 h contra 78 h disponíveis (sem os fluxos de salário). Com os fluxos
  antecipados para 09/11, de 36 a 74 h: ainda cabe, mas sobra pouca margem para correções.
- **11 perguntas** (seção 5) antes de codar; três delas travam itens de 04/11 (Q-T1, Q-T2, Q-T3).

## 1. O que já está pronto e muda

| Já pronto | O que muda | Decisão |
|---|---|---|
| **Cadastro de colaborador (F39, b1):** o DP cadastra, edita e desliga; o cadastro novo vai ao gestor do centro de custo e ao RH (P-91) | O **RH começa** e o **DP aprova**. O DP e o Gestor passam a **consultar**. É preciso uma etapa nova na fila, "DP aprova", e mudar as permissões do seed | T-11 |
| **Exportação da lista de colaboradores:** só o DP (P-56) | O **RH também exporta**. As outras listas de RH e DP já exportam para os dois | T-13 |
| **Retenção do b7:** limpeza das linhas das prévias e cargas depois de 90 dias (P-104), com o valor no registro LGPD | **Sem retenção:** desligar a limpeza, tirar o prazo do registro LGPD e da tela | T-10 |
| **Usuários (b5):** e-mail com link e senha provisória (hoje vai para a caixa de teste); sem reenvio | Ligar ao **e-mail do TI** (dependência crítica, 29/10) e incluir o **reenvio do e-mail de acesso** (substitui o comando P-130) | T-05 |
| **Roteiros da Meire e da Ivonilda e estimativa de 23/10:** plano B com senha entregue em mãos (r3b) | **Sai o plano B.** Sem e-mail, o teste de 04/11 não começa. O roteiro diz isso e mostra o reenvio | T-05 |
| **Tipos de efeito da emenda (B):** aviso "o Jurídico valida os valores antes do primeiro uso (T3)" na tela e nos documentos | **Sai a condição do Jurídico** | T-09 |
| **Organograma (D):** abaixo do corte, a **função** do cadastro × quantidade (P-129, D-c); sem filtro | Abaixo do corte, **cargo/função-nível** × quantidade, e um filtro **"Posição ocupada" / "Quadro aprovado"** | T-14 |
| **F8b (aguardando o seu QA):** mudança de salário do cargo decidida por quem vê salário | **Não mexo** até a sua confirmação da P-132 (os gestores aprovam salário nos fluxos novos sem estar entre quem vê salário) | T-03 |
| **Segregação P-87:** quem administra grupos não vê salário | O **Administrador vê salário** (P-132): a regra precisa sair ou mudar (Q-T4). Só depois da confirmação da P-132 | T-03 |
| **Plano do DE → PARA:** entrega depois da P-118; pendência "para o RH" | A pendência vai para a **Central** (a fila "Aprovações", que é a Central provisória, D40), na mesma lista do aviso da P-118. O DE → PARA sobe para antes de 04/11 | T-08 |
| **Plano da P-112** (descrição, sem código) | Passa a ser entrega: **CPF e salário** embaralhados na carga, e o XML do eSocial embaralhado com a mesma chave | T-01 |
| **Roteiro de subida da homologação (b10):** primeiro administrador = Bruno | O primeiro administrador passa a ser o **Tadeu**. Os acessos do gestor da área piloto e do Tadeu entram para 09/11 | T-02 |

O que **não muda**: P-115 (nível separado do cargo, como já está), P-122, P-113 a P-116 (fora da 1.1), P-78 (fonte
fictícia do organograma), P-86 e P-111 (provisório mantido).

## 2. O que precisa estar pronto, por teste

### Teste da Meire (DP) — 04/11

| # | Item | Horas | Depende de |
|---|---|---|---|
| A1 | **Cadastro iniciado pelo RH, DP aprova;** DP e Gestor consultam (permissões, etapa "DP" na fila, telas e roteiro) | 1,5 – 2,9 | **Q-T1, Q-T2** |
| A2 | **Exportação:** CSV da lista de colaboradores também para o RH | 0,3 – 0,7 | — |
| A3 | **Retenção para sempre:** desligar a limpeza, ajustar o registro LGPD e a tela (P-104) | 0,7 – 1,5 | Q-T11 |
| A4 | **RH consulta o histórico** dos colaboradores (P-111, já planejado) | 0,3 – 0,7 | — |
| A5 | **Embaralhamento (P-112):** CPF e salário, determinístico, chave fora do banco e do Git, aplicado na carga e no XML do eSocial | 1,5 – 2,9 | Variante A ou B do plano da P-112 (Q-T3) |
| A6 | **Salário do colaborador vindo da carga:** campo restrito (só quem vê salário), cada visualização na trilha; **sem** os fluxos de mudança | 1,5 – 2,9 | **Q-T3**; quem vê salário (P-132, confirmação) |
| A7 | **E-mail do TI:** adaptador de envio no lugar da caixa de teste | 1,5 – 2,9 | **TI até 29/10 (crítico)** |
| A8 | **Reenviar o e-mail de acesso** (substitui o comando P-130) | 0,7 – 1,5 | Q-T7 |
| A9 | **Lista de pendências na Central** (fila "Aprovações") e o aviso de **centro de custo inativado** (P-118) | 1,5 – 2,9 | — |
| A10 | **DE → PARA de centros de custo** (tela, planilha, conversão na prévia, linha sem correspondência gravada sem centro de custo com pendência) | 2,9 – 5,9 | Tabela da Meire até 27/10 (só para a carga real; o código não espera) |
| A11 | **Instalar a homologação** na máquina do TI, com o Tadeu como primeiro administrador | 1,5 – 2,9 | **TI até 27/10** |
| A12 | Documentos: roteiros sem o plano B, estimativa, roteiro de subida | 0,5 – 1 | — |
| A13 | **Carga da tabela de cargos a partir da tabela de funções do Alterdata** (item novo, retorno da Meire 19/10, M-02): prévia, nível separado do nome e marcado para revisão do RH, aprovação pela fila, sem salário (plano do DE → PARA, seção 3B) | 2,9 – 5,9 | **P-136** (departamento do cargo); P-135 |
| | **Subtotal** (com A13) | **17,3 – 34,6 h** | |

### Teste da Ivonilda (RH) — 05/11

| # | Item | Horas | Depende de |
|---|---|---|---|
| B1 | **Tirar a condição do Jurídico** dos tipos de efeito (texto da tela e documentos) | 0,2 – 0,5 | — |
| B2 | Ligar a cópia dos centros de custo ao **Vértice** de verdade (já estava na estimativa, r6) | 1,5 – 2,9 | API da Alessandra (D26) |
| B3 | *Condicional:* faixas salariais (48), já estava na estimativa (r7) | 1,5 – 2,9 | D55 e campos [PROPOSTA] |
| | **Subtotal** | **1,7 – 3,4 h** (com B3: 3,2 – 6,3 h) | |

### Teste dos gestores e da Diretoria — 09/11 (gestor da área piloto, Antonio Augusto e Antonio Tadeu)

| # | Item | Horas | Depende de |
|---|---|---|---|
| C1 | **Organograma: filtro "Posição ocupada" / "Quadro aprovado"** sobre a fonte fictícia (quadro = ocupadas + vagas) | 0,7 – 1,5 | Q-T6 |
| C2 | **Organograma: "cargo/função-nível"** abaixo do corte | 1,5 – 2,9 | **Q-T5** |
| C3 | Acessos do gestor da área piloto e do Tadeu pelo e-mail; o Tadeu também administrador (e Gestor de área, S7) | 0,3 – 0,7 | A7 (e-mail do TI) |
| C4 | Central e matriz de aprovadores, emenda de feriados e procuração (já estavam na estimativa: r8, r9, r10). A emenda fica mais simples sem o Jurídico (T-09); a hierarquia real sai (P-78 mantida) | 14,7 – 26,3 | D40, D49, D50 |
| | **Subtotal** | **17,2 – 31,4 h** | |

## 3. O que pode ficar para depois do aceite de 12/11

| # | Item | Horas | Por quê |
|---|---|---|---|
| D1 | **Os 3 fluxos de mudança de salário** (promoção, dissídio, ajuste/correção): tela de pedido, etapas em sequência ou paralelas (DP/RH, gestores, Diretoria), salário do colaborador atualizado só no fim, trilha | 2,9 – 5,9 (G), até 5,9 – 10,2 (GG) se as etapas forem por hierarquia | Depende da **confirmação da P-132** (gestores aprovam sem ver salário?) e da **validação da Priscila**. **Se a Priscila validar até 28/10, dá para entrar em 09/11** (ver seção 4) |
| D2 | Reteste do que os gestores apontarem em 09/11 | — | T-04 (P-117): formalizado por e-mail, reteste depois do aceite |
| D3 | "Quadro aprovado" real (vagas aprovadas) | — | Vagas (10, entrega 2.1); até lá, o quadro da fonte fictícia |
| D4 | Hierarquia real do organograma | — | P-78 confirmada como está (fonte fictícia) |

## 4. Horas × disponíveis

Bruno, 6 h por dia útil, a partir de 20/10 (terça), sem o feriado de 02/11.

| Até | Dias úteis | Disponíveis | O que falta (acumulado) | Cabe? |
|---|---|---|---|---|
| 03/11 (véspera da Meire) | 10 | 60 h | 17,3 – 34,6 h (com A13) | **Sim** |
| 04/11 (véspera da Ivonilda) | 11 | 66 h | 19,0 – 38,0 h (com B3: 20,5 – 40,9 h) | **Sim** |
| 06/11 (véspera de 09/11) | 13 | 78 h | 36,2 – 69,4 h (com B3: 37,7 – 72,3 h) | **Sim** |
| 06/11, com os fluxos de salário em 09/11 | 13 | 78 h | 39,1 – 79,6 h | **No limite:** o pior caso passa das 78 h (A13 entrou em 19/10) |
| 11/11 (véspera do aceite) | 16 | 96 h | o mesmo, mais as correções de 04 e 05/11 | **Sim** |

## 5. Perguntas antes de codar

| # | Pergunta | Trava | Para quem |
|---|---|---|---|
| **Q-T1** | "Cadastro sempre começa pelo RH e o DP aprova": vale só para **incluir** ou também para **alterar** dados cadastrais? E o **desligamento** (hoje o DP pede e o gestor aprova)? E a **carga inicial** (hoje o DP gera e o RH aprova, e o contrário)? | A1 | Tadeu |
| **Q-T2** | "Gestor consulta": o gestor vê **todos** os colaboradores ou só os do **centro de custo dele** (P-51, em aberto)? | A1 | Tadeu |
| **Q-T3** | A planilha da carga de 04/11 já traz o **salário**? Se sim, ele entra no cadastro já em 04/11 (A6), embaralhado nos testes. Variante do embaralhamento: **A (irreversível)** ou **B (reversível)**? Quem guarda a chave? | A5, A6 | Tadeu |
| **Q-T4** | O Administrador vê salário (P-132). A regra P-87 ("quem administra grupos não vê salário") **sai**? | P-132 | Bruno, com o Tadeu |
| **Q-T5** | "Cargo/função-nível" no organograma: o nível vem de onde? (a) ligar o colaborador a um **cargo da tabela** (F8), que tem o nível; (b) um campo **nível** no colaborador; (c) continuar com a **função** | C2 | Tadeu |
| **Q-T6** | "Quadro aprovado": até existir vaga (2.1), vale o quadro da **fonte fictícia** (posições ocupadas + vagas)? | C1 | Bruno |
| **Q-T7** | Reenviar o e-mail de acesso: pela **tela Usuários** (o ADMIN clica) ou só **comando no servidor**? Passa pela fila (gera senha provisória nova)? | A8 | Bruno |
| **Q-T8** | **Aceite:** o documento diz 22/01/2027; a v2.4 (12.3) põe 22/01 como correção e reteste da Onda 3 e o aceite final em **26/01** (ou 27/01). Qual vale? **[DIVERGÊNCIA DOCUMENTAL]** | Cronograma | Tadeu |
| **Q-T9** | O cadastro iniciado pelo RH contraria a 39 [DEF] da v2.4 ("o DP cadastra, edita e desliga"). Registro como divergência resolvida pela decisão do Tadeu (posterior)? | A1 | Bruno |
| **Q-T10** | Fluxos de salário: "gestores" é o **gestor do centro de custo** (E9) ou a **hierarquia acima** dele? As aprovações são **em sequência** ou **em paralelo**? (a Priscila valida) | D1 | Priscila / Tadeu |
| **Q-T11** | "Guardadas para sempre" vale também para as **prévias não aprovadas** e para o **arquivo convertido**? O registro LGPD passa a dizer "sem prazo, decisão do encarregado em 19/10" | A3 | Tadeu |

## 6. Ordem proposta (uma branch por entrega, plano no primeiro commit, "Pode mergear" antes do merge)

1. **F8b** e o plano do DE → PARA (aguardam o seu QA e o "Pode mergear").
2. **Pacote de ajustes de 04/11:** A2 (exportação), A3 (retenção), A4 (P-111), B1 (Jurídico), A12 (documentos). Pequeno, sem pergunta que trave (Q-T11 só ajusta o texto).
3. **A1, cadastro iniciado pelo RH**, depois de Q-T1 e Q-T2.
4. **A5 + A6, embaralhamento e salário na carga**, depois de Q-T3.
4a. **A13, carga da tabela de cargos a partir da tabela de funções do Alterdata** (item novo, Meire 19/10): prévia, revisão
   do nível, aprovação pela fila, sem salário. Depois da P-136.
5. **A9, lista de pendências na Central + P-118**, e em seguida **A10, DE → PARA**.
6. **A7 + A8, e-mail do TI e reenvio**: o adaptador fica pronto antes, testado com um servidor de e-mail falso, e é ligado quando o TI entregar (29/10).
7. **A11, homologação na máquina do TI** (27/10).
8. **09/11:** C1, C2 (depois de Q-T5), C3 e C4, conforme as dependências de terceiros.
9. **Depois do aceite (ou 09/11, se a Priscila validar até 28/10):** D1, os fluxos de salário, com a confirmação da P-132.
