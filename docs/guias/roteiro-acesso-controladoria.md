# Roteiro — acesso da Controladoria ao custo de pessoal (8443)

Decisão do Bruno (17/11/2026): grupo **CONTROLADORIA** com **Custo de pessoal (eSocial) × Ver**, **Custo de pessoal — visão individual × Ver** e **× Exportar**, **sem "Salário × ver"**. Finalidade LGPD: **revisão do budget da Controladoria**. Sem desenvolvimento: tudo pelas telas do 8443 (https://10.100.2.52:8443), com pedido e aprovação.

## Antes de começar

| | |
|---|---|
| **Ordem** | 1 Finalidade (LGPD) → 2 Grupo → 3 Permissões → 4 Usuário → 5 Conferência. A ordem importa: o usuário só pode ser criado com o grupo já aprovado. Se o grupo ainda não tiver a visão individual, o pedido do usuário vai para o RH em vez de ir para a aprovação de acesso sensível. |
| **Quem pede** | O **Bruno** (grupo ADMIN). Ele **não** pode estar no grupo CONTROLADORIA: quem pede não dá permissão sensível a um grupo do qual faz parte (Q-T4). |
| **Quem aprova** | **RH** (5 pessoas ativas): a criação do grupo. **DIRETORIA** (3 pessoas ativas): as permissões, o usuário e o LGPD. Quem pede nunca aprova o próprio pedido. |
| **Onde se aprova** | **Aprovações** › aba **Para eu decidir** › abrir o pedido › **Aprovar** (ou **Reprovar**, com motivo). |
| **Depende de** | O Germano só vê agosto depois que a **Meire aprovar a competência 08/2026** (Custo de pessoal · eSocial › Conferência e aprovação › **Aprovar e liberar**). Hoje a importação está pendente. |
| **E-mail** | O e-mail corporativo **pessoal** do Germano. Caixa compartilhada não serve de login. |

## 1. Finalidade no LGPD (encarregado: Tadeu)

> **Limite da tela:** a tela **LGPD** registra só a **base legal** e a **retenção** de cada tratamento. A **finalidade** é um texto fixo no sistema. O item **Remuneração** hoje diz que a visão individual é "só para o DP e a DIRETORIA". **A finalidade "revisão do budget da Controladoria" não pode ser escrita pela tela.** Sem desenvolvimento, ela fica registrada por escrito (1.1) e na base legal (1.2 a 1.5). Atualizar o texto do sistema é um ajuste pequeno, que depende da sua autorização.

| # | Quem | O que fazer | O que deve aparecer |
|---|---|---|---|
| 1.1 | Tadeu | Responder por e-mail ao Bruno: aprova a finalidade **revisão do budget da Controladoria** para o grupo CONTROLADORIA, com visão individual e exportação, e escolhe a **base legal** (art. 7º; a escolha é dele, o sistema não sugere). O Bruno registra a resposta no `decisoes-em-aberto.md` (AA-18) | O e-mail do Tadeu com a finalidade e a base legal |
| 1.2 | Bruno | No menu, abra **Segurança** › **LGPD** | O **Encarregado (D56)** e a seção **Tratamentos e base legal** |
| 1.3 | Bruno | No item **Remuneração**, abra **Registrar base legal e retenção**. Mantenha a base que já está marcada (**Cumprimento de obrigação legal ou regulatória (art. 7º, II)**) e marque a que o Tadeu escolheu no 1.1. Não mexa na retenção. Clique em **Enviar para confirmação** | "Enviado para confirmação do encarregado (dupla checagem)…" e, no item, **Aguardando confirmação (pedido de … por …)** |
| 1.4 | Tadeu (DIRETORIA) | **Aprovações** › **Para eu decidir** › o pedido do LGPD › confira o "de → para" da base legal › **Aprovar** | O pedido sai de **Para eu decidir** |
| 1.5 | Bruno | Volte a **Segurança** › **LGPD** | Em **Remuneração**, a nova base legal e **Situação: Confirmada por (login do Tadeu) em (data)** |

> **Atenção:** hoje a base legal de **Remuneração** está confirmada pelo **usuário de teste da Diretoria** (30/10), e não pelo Tadeu. Os passos 1.3 a 1.5 corrigem isso, porque a confirmação passa a ser dele.

## 2. Criar o grupo (pede: Bruno · aprova: RH)

| # | Quem | O que fazer | O que deve aparecer |
|---|---|---|---|
| 2.1 | Bruno | No menu, abra **Segurança** › **Grupos de usuários** e clique em **Novo grupo** | A tela **Novo grupo**, com **Código** e **Nome** |
| 2.2 | Bruno | **Código:** `CONTROLADORIA` · **Nome:** `Controladoria` · clique em **Criar grupo** | Abre o pedido **Novo grupo CONTROLADORIA (Controladoria)**, com "Enviado para aprovação. A mudança só vale depois de aprovada" |
| 2.3 | Uma pessoa do RH | **Aprovações** › **Para eu decidir** › o pedido › **Aprovar** | O pedido sai de **Para eu decidir** |
| 2.4 | Bruno | **Segurança** › **Grupos de usuários** › **Visualizar** em CONTROLADORIA | **Grupo CONTROLADORIA**, Situação **Ativo**, Tipo **Criado na aplicação**, nenhuma caixa marcada e "Ninguém neste grupo." |

## 3. Dar as permissões (pede: Bruno · aprova: DIRETORIA)

| # | Quem | O que fazer | O que deve aparecer |
|---|---|---|---|
| 3.1 | Bruno | No Grupo CONTROLADORIA, em **O que este grupo pode fazer**, marque **só** estas 3 caixas: **Custo de pessoal (eSocial)** › **Ver**; **Custo de pessoal — visão individual (sensível)** › **Ver** e **Exportar** | Ao marcar a visão individual, o aviso "Permissão sensível: verbas e salário de cada pessoa…" |
| 3.2 | Bruno | Confira que **Salário**, **Salário da minha equipe** e as demais caixas estão **desmarcadas** e clique em **Salvar alterações** | "Enviado para aprovação. A mudança só vale depois de aprovada" |
| 3.3 | Uma pessoa da DIRETORIA (de preferência o Tadeu) | **Aprovações** › **Para eu decidir** › **Permissões do grupo CONTROLADORIA** › confira o "de → para" (de nenhuma para as 3 permissões) › **Aprovar** | O pedido sai de **Para eu decidir** |
| 3.4 | Bruno | Abra de novo o Grupo CONTROLADORIA | As 3 caixas marcadas, e nenhuma outra |

## 4. Criar o usuário do Germano (pede: Bruno · aprova: DIRETORIA)

| # | Quem | O que fazer | O que deve aparecer |
|---|---|---|---|
| 4.1 | Bruno | No menu, abra **Segurança** › **Usuários** e clique em **Novo usuário** | A tela **Novo usuário**, com **E-mail corporativo**, **Grupos** e o vínculo com o colaborador. Se aparecer "Criar usuário está indisponível até o TI ligar o envio de e-mail.", pare: o envio de e-mail do 8443 está desligado (veja a nota do fim) |
| 4.2 | Bruno | **E-mail corporativo:** o do Germano. **Grupos:** marque **só** **Controladoria (CONTROLADORIA)**. **Colaborador:** deixe sem vínculo; o acesso não depende dele | O texto "A criação vai para aprovação (grupo com salário ou Gestor de área: aprovação de acesso sensível…)" |
| 4.3 | Bruno | Clique em **Enviar para aprovação** | Abre o pedido **Novo usuário (login)**, com "Enviado para aprovação. O usuário só muda depois de aprovado" |
| 4.4 | Uma pessoa da DIRETORIA (não o Bruno) | **Aprovações** › **Para eu decidir** › o pedido › **Aprovar** | O pedido sai de **Para eu decidir** |
| 4.5 | Bruno | **Segurança** › **Usuários**: no quadro **E-mails de acesso**, veja a linha do envio. Depois, **Visualizar** no usuário do Germano | O envio com a situação de enviado (se aparecer "Falhou", confira o endereço). No usuário: **Senha: Provisória (1º acesso pendente)**. **Não abra o e-mail do Germano** |
| 4.6 | Bruno | Mande ao Germano, pelo Teams, o **guia de uso da Controladoria** (`guia-controladoria.docx`) e avise que o link do e-mail vale **24 horas** | — |
| 4.7 | Bruno, só se passar de 24 h | No usuário do Germano, clique em **Reenviar e-mail de acesso**. O reenvio não passa por aprovação e fica na trilha | Uma senha provisória nova, que vale 24 h |

## 5. Conferência final (Germano, com o guia)

| # | Quem | O que fazer | O que deve aparecer |
|---|---|---|---|
| 5.1 | Germano | Seguir o **guia de uso da Controladoria**, passos 1 a 7 | O menu com **Início, Aprovações, Departamento Pessoal (Custo de pessoal · eSocial) e Trocar senha**; a tabela com o filtro **Empresa = 00001**; o Excel com o rodapé **Aprovado por …** |
| 5.2 | Bruno | **Segurança** › **LGPD** › **Acessos a dados restritos** e, no custo, a aba **Histórico** | As consultas e a exportação do Germano registradas, com hora e login |

## Notas

- **E-mail no 8443:** se o e-mail de acesso não chegar, confira se o compose foi subido sem `-f` (com `-f`, o override do envio cai). Não use `-f`.
- **Textos da tela:** quem só consulta vê os avisos escritos para a Diretoria ("A Diretoria só vê competências aprovadas", "a exportação fica com o DP"). Na tabela, o texto "a tabela por funcionário é vista pelo DP e pela Diretoria" fica desatualizado com a Controladoria. Corrigir esses textos é desenvolvimento e depende de autorização.
- **Sem dados reais neste roteiro:** nenhum nome de colaborador, CPF ou valor.
