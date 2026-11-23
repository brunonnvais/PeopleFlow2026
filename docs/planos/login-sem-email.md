# Login sem e-mail individual — proposta para o Tadeu

Proposta fechada, sem código. Pedido do Bruno (23/11/2026). Para decisão do Tadeu (encarregado da LGPD).

## 1. Por que

**Regra da empresa (Bruno, 23/11):** a maior parte da operação não tem e-mail corporativo individual. Usa caixa compartilhada, e isso vai continuar.

**Na Onda 2 (07/12 a 27/01):** os gestores da operação passam a aprovar férias e ponto no PeopleFlow. Cada um precisa de uma conta só sua.

**Hoje o sistema depende do e-mail em três pontos:**

| Ponto | Regra | Como funciona hoje |
|---|---|---|
| Login | L2 [DEF] | O login **é** o e-mail corporativo |
| Primeiro acesso | L3 | A senha provisória chega pelo e-mail, com um link |
| "Esqueci a senha" | L5 | O link de redefinição chega pelo e-mail |

**Por que a caixa compartilhada não resolve:** entrar por ela daria a várias pessoas a mesma conta, e a trilha deixaria de dizer quem aprovou. Mandar a senha ou o link para ela entregaria a conta de um gestor a todos que leem a caixa.

**O que precisa de decisão:** a proposta altera a **L2**, que é [DEF], e o meio de entrega da **L3** e da **L5**.

## 2. Proposta

### 2.1 Login separado do e-mail

- **Uma conta por pessoa, sempre.** Nunca uma conta para um grupo ou para uma caixa compartilhada.
- **O login passa a ser um identificador próprio, separado do e-mail.**
  - Para quem tem e-mail individual, continua o e-mail, como hoje. Ninguém muda.
  - Para quem não tem, o login é o **código da empresa + matrícula** (ex.: `00001-1234`), lido do cadastro do colaborador ligado ao usuário (L8). Só a matrícula não basta, porque ela se repete entre empresas (D55).
- **Não usar o CPF como login.** É dado pessoal de mais peso, aparece digitado na tela de entrada e viraria chave de busca para quem tenta adivinhar senha.
- **O e-mail fica opcional e serve só para avisos sem conteúdo sensível.**
  - Exemplo: "Você tem pedidos para decidir no PeopleFlow."
  - Nunca vai no aviso: nome de colaborador, salário, CPF, link de senha ou o pedido em si.
  - O aviso pode ir para uma caixa compartilhada, porque não abre nada sem login.

### 2.2 Primeiro acesso sem e-mail

1. **Pedido:** o TI pede o usuário pela tela (L1), como hoje, com o login `empresa-matrícula` e sem e-mail.
2. **Aprovação:** outra pessoa aprova o pedido, como hoje. Quem pede não aprova.
3. **Senha provisória:** depois da aprovação, o sistema gera a senha provisória e a mostra **uma única vez**, na tela de quem vai entregá-la. Ela não fica salva em lugar nenhum, só o hash. Quem entrega é o TI ou alguém do RH indicado.
4. **Entrega:** fora de qualquer caixa compartilhada. **Pessoalmente** ou **por telefone à própria pessoa**. Nunca por e-mail compartilhado, grupo de mensagens ou papel deixado na mesa.
5. **Registro na trilha:** quem entregou, para quem e quando.
6. **Validade:** a provisória vale **24 horas** e uma única vez. A troca é obrigatória no primeiro acesso (L4).
7. **Confirmação do usuário:** no primeiro acesso, a pessoa vê "Senha provisória entregue por (nome) em (data)". Se não reconhecer, avisa o TI, que invalida a senha.

### 2.3 "Esqueci a senha" pela fila de aprovação

1. **Pedido:** na tela de entrada, **Esqueci a senha** › a pessoa informa o login (`empresa-matrícula`). O sistema cria um **pedido de redefinição** na fila de aprovação.
   - A resposta é sempre a mesma: "Pedido registrado; procure o RH ou o seu gestor". Assim ninguém descobre se o login existe.
2. **Limites do pedido:**
   - no máximo **1 pedido aberto por conta**;
   - o pedido expira em 48 horas;
   - repetir não gera aviso novo.
3. **Quem decide:** uma pessoa do RH, ou o gestor do centro de custo da pessoa. **Nunca a própria pessoa** (quem pede não aprova).
   - Antes de aprovar, quem decide confirma a identidade **pessoalmente ou por telefone a um número já conhecido (o cadastro de hoje não tem telefone confiável para isso)** e marca essa confirmação no pedido.
4. **Aprovado:**
   - a senha antiga deixa de valer;
   - todas as sessões da pessoa são encerradas;
   - a senha provisória é mostrada uma vez a quem aprovou, que a entrega como no 2.2;
   - tudo fica na trilha.
5. **Reprovado ou expirado:** nada muda e a trilha registra.
6. **Com segundo fator:** se o segundo fator já existir (Thiago, pergunta 4), a redefinição de senha **não** o dispensa. A perda do celular vira outro pedido na mesma fila: "redefinir o segundo fator de (pessoa)", aprovado por outra pessoa.

**Quem tem e-mail individual** continua com o "esqueci a senha" por e-mail de hoje (L5) e pode usar também a fila.

## 3. Impacto em LGPD, trilha e segurança

| Tema | Impacto | O que a proposta faz |
|---|---|---|
| **LGPD — dado novo?** | Nenhum dado novo. A matrícula e o código da empresa já estão no cadastro. O e-mail fica opcional, então se guarda **menos** dado | Atualizar o texto do item "Usuários" no registro LGPD: login por matrícula para quem não tem e-mail e e-mail opcional só para avisos |
| **LGPD — caixa compartilhada** | Hoje é o risco maior: senha ou link numa caixa lida por várias pessoas | Proibido por regra do sistema: o aviso nunca leva senha, link de senha nem dado de pessoa |
| **Trilha** | Hoje não registra quem entregou a senha provisória | Registra o pedido, a aprovação, a confirmação de identidade, a entrega e o primeiro acesso. Cada aprovação de férias e ponto fica com o login individual do gestor |
| **Adivinhação de senha** (Thiago, pergunta 2) | Matrícula é mais fácil de adivinhar que e-mail: costuma ser sequencial. Hoje a espera por conta (de 1 a 30 s) zera quando o servidor reinicia e não tem teto | **Entra junto, obrigatório:** contagem de falhas seguidas **gravada por conta** e teto. Perto de 100 falhas seguidas, a senha deixa de ser aceita e só a redefinição pela fila destrava (NIST SP 800-63B-4). A tentativa barrada pela espera não grava uma linha por requisição na trilha (pergunta 2, item 4) |
| **Pedido de redefinição usado por terceiros** | Alguém pode pedir a redefinição de outra pessoa | O pedido sozinho não muda nada; só a aprovação, com identidade conferida, muda. Um pedido aberto por conta. A pessoa é avisada no próximo login se houve um pedido que ela não fez |
| **Quem aprova vê a senha provisória** | Quem entrega conhece a provisória por até 24 h | Vale uma vez e 24 h, a troca é obrigatória, a entrega fica na trilha e a pessoa vê quem entregou. Com o segundo fator, a provisória sozinha não entra |
| **Sessões** (Thiago, pergunta 1) | Hoje "Sair" e a redefinição derrubam todas as sessões da pessoa (versão de sessão) | Basta para esta proposta. A tabela de sessões fica para quando entrar o segundo fator, como o Thiago recomenda |
| **Segundo fator** (Thiago, pergunta 4; L9 [PROPOSTA]; P-82) | O gestor da operação vê "Salário da minha equipe". Pela recomendação do Thiago, segundo fator para todos antes da produção | Recomendação: aplicativo autenticador (TOTP) no celular da pessoa, que não depende de e-mail. A perda do celular vai para a fila (2.3, item 6). **Fora desta estimativa**; decisão da P-82 |

## 4. Estimativa e onda

| Parte | Horas |
|---|---|
| Login separado do e-mail: identificador próprio, e-mail opcional, tela de entrada ("E-mail ou matrícula"), cadastro de usuário, migração sem mudar quem já entra pelo e-mail | 10 – 14 |
| Primeiro acesso sem e-mail: senha mostrada uma vez, registro da entrega, validade de 24 h, confirmação no primeiro acesso | 10 – 14 |
| "Esqueci a senha" pela fila: pedido público, limites, confirmação de identidade, encerramento das sessões, trilha | 14 – 20 |
| Contagem de falhas por conta, gravada, com teto (pergunta 2 do Thiago) | 6 – 8 |
| Avisos por e-mail sem conteúdo sensível (endereço opcional, inclusive caixa compartilhada) | 4 – 6 |
| Testes (unidade, MySQL real, ponta a ponta inclusive no celular), registro LGPD e guia do gestor | 14 – 20 |
| **Total** | **58 – 82 h** |

**Fora da estimativa:**
- segundo fator (TOTP, P-82): cerca de 24 a 32 h, que entram depois e reaproveitam a fila;
- a tabela de sessões (pergunta 1 do Thiago).

**Em que onda entra:** no **começo da Onda 2** (a partir de 07/12), **antes** de os gestores da operação receberem acesso para férias e ponto. Sem isso, eles não têm como entrar com conta própria. Ordem sugerida:

1. contagem de falhas por conta;
2. login separado;
3. primeiro acesso;
4. "esqueci a senha" pela fila;
5. avisos.

Na Onda 1 nada muda: os pilotos de hoje têm e-mail individual.

## 5. O que o Tadeu decide

1. **Alterar a L2 [DEF]:** login pelo e-mail para quem tem e-mail individual, e pelo `empresa-matrícula` para quem não tem.
2. **L3 e L5 sem e-mail:** a senha provisória é entregue pessoalmente ou por telefone, com registro na trilha. O "esqueci a senha" passa pela fila de aprovação.
3. **Quem entrega a senha provisória** no primeiro acesso: o TI, ou alguém do RH indicado.
4. **Quem decide o pedido de redefinição:** o RH, o gestor do centro de custo, ou os dois.
5. **O aviso pode ir para uma caixa compartilhada**, desde que nunca leve dado de pessoa nem link de senha.
6. **Segundo fator (P-82):** decidir junto ou depois. Recomendação do Thiago: TOTP para todos antes da produção.
