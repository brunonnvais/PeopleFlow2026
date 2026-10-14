# PeopleFlow — Respostas às perguntas urgentes do Bruno

**De:** Antonio Tadeu · **Para:** Bruno Novais, com cópia para a Priscila · **Data:** 14/10/2026

As 6 perguntas de 13/10 estão respondidas abaixo, já com as correções da conversa de 14/10. Tudo está na Especificação Funcional v2.4 (Seções 6.6 a 6.9, decisões D51 a D58). Onde a resposta mudou o que você tinha marcado, está dito.

## 1. Dupla checagem e aprovação

| Item | Resposta |
|---|---|
| 1.1 | Toda alteração de dado exige dupla checagem (como diz a Espec.). |
| 1.2 | O gestor aprova o que é da gestão (desligamento, cargo, centro de custo). O RH aprova o resto. Enquanto o centro de custo não tiver gestor atribuído, o RH aprova. |
| 1.3 | Na carga inicial, quem gera não aprova: a Meire gera e a Ivonilda confere e aprova; quando a Ivonilda gera, a Meire confere e aprova. |
| 1.4 | Aprovação do arquivo inteiro, de uma vez, depois das duas conferências do item 2. |

## 2. Linhas com erro na carga

| Item | Resposta |
|---|---|
| 2.1 | Tudo ou nada: se houver erro, não grava nada até o arquivo inteiro estar certo. Matrícula repetida sempre vai para decisão de uma pessoa. |
| 2.2 | Duas conferências. **Automática:** o sistema confere 100% das linhas (datas, campos vazios, CPF, matrícula repetida). **Humana:** 20% das linhas contra o PDF de origem, amostra aleatória dividida entre as duas empresas (303 e 190). Todas as linhas da amostra precisam estar corretas; se alguma estiver errada, confere todas. O sistema registra quem conferiu, quem aprovou, a data, o tamanho da amostra e o resultado. |

## 3. Cronograma e o teste da Meire

| Item | Resposta |
|---|---|
| 3.1 | Onda 1 com as entregas 1.0 e 1.1. Em 14/10 o pacote cresceu (ver "O que mudou na Onda 1", abaixo). |
| 3.2 | 04/11. |
| 3.3 | Dados reais. |
| 3.4 | Representante legal da LGPD (encarregado formal): Antonio Tadeu. **Ponto para você confirmar:** como o teste de 04/11 usa dados reais, o mínimo de LGPD entra na Onda 1: base legal, perfis com sigilo e trilha de auditoria. Isso muda o "LGPD nas Ondas 2 e 3" do e-mail de 09/10. O resto da LGPD continua nas Ondas 2 e 3. |

## 4. Arquivo da carga

| Item | Resposta |
|---|---|
| 4.1 | O DP (Meire ou equipe). |
| 4.2 | Relatórios do Alterdata em PDF, convertidos por IA. O Alterdata só gera PDF. |
| 4.3 | O sistema lê Excel direto. |
| 4.4 | Ferramenta: Claude. Aprovação do uso: Antonio Tadeu. O arquivo precisa trazer CPF, código da empresa, matrícula, nome, admissão, função, centro de custo, departamento e turno. A chave de ligação é CPF mais código da empresa. |

## 5. Acesso das pessoas ao sistema

Quem usa: DP, RH, diretoria e gestores, no máximo 25 pessoas. Os 493 colaboradores não são usuários.

| Item | Resposta |
|---|---|
| 5.1 | O TI cria o login. O sistema envia um e-mail com o link de acesso e a senha provisória. |
| 5.2 | E-mail corporativo, padrão para todos. |
| 5.3 | Por e-mail, como no item 5.1. **Isso precisa ser desenvolvido:** o PeopleFlow hoje não envia e-mail. Dependemos de um serviço de e-mail do TI, e preciso do prazo de vocês. |
| 5.4 | Sim, troca obrigatória no primeiro acesso. |
| 5.5 | Tem que haver a opção "esqueci a senha", pelo mesmo envio de e-mail. |
| 5.6 | Sim, o login fica ligado ao cadastro do colaborador. Senha forte (maiúscula, minúscula, caractere especial, número e tamanho mínimo; proposta: 12 caracteres) e troca obrigatória a cada 90 dias, por política interna. |

## 6. eSocial: salário e identificação

| Item | Resposta |
|---|---|
| 6.1 | O salário do S-1200 é comparado com a tabela de cargos e salários (entrega 1.1), por **faixa percentil em cadastro** (novo, funcionalidade 48). Os limites são parâmetros que o RH cadastra, não valores fixos. A comparação de salário só roda depois que a tabela de cargos e a faixa existirem; a checagem do eSocial da entrega 1.0 não compara salário. |
| 6.2 | Só o salário base. |
| 6.3 | A regra é por **grupo de usuários**, e o grupo é cadastro. "Ver salário" é permissão própria dada a grupos; estar no DP ou no RH não dá acesso por si só. O administrador não vê salário por padrão. Os membros iniciais do grupo eu defino antes de 04/11. Perfil novo, **Gestor de área** (D58, S7 a S9): separado do administrador, com visão de TI/Projetos, DP e, só durante a implementação e validação, RH; não administra o sistema; entra no grupo de salário por inclusão explícita; a inclusão do próprio titular é aprovada por outra pessoa. Retirar o acesso a RH depois é só mudar a permissão (cadastro). |
| 6.4 | CPF mais código da empresa (a mesma pessoa pode ter vínculo nas duas empresas). |
| 6.5 | Sim, o CPF é guardado no cadastro, com acesso restrito. |

## O que mudou na Onda 1 (decisão de 14/10)

O pacote da Onda 1 passou a incluir, além da 1.0 e da 1.1: emenda de feriados (pedida pelo AAV), calendário de feriados e tipos de efeito (cadastros), organograma gráfico em cascata, vínculo do gestor a cada centro de custo, etiquetas de regime, procuração de gestor (atribuição temporária, no conceito da procuração do Vértice), grupos de usuários e faixas salariais. Os aceites e os testes não mudam (12/11, 10/12 e 26/01). Isso consome parte da margem de 20% a 30% que vocês informaram.

## O que preciso de vocês

1. Confirmar até 16/10 que o pacote da Onda 1 cabe sem mover os aceites, com a estimativa de horas.
2. Confirmar o mínimo de LGPD na Onda 1 (item 3.4).
3. Dizer o prazo do envio de e-mail (item 5.3) e do serviço do TI.
4. Conferir como funciona a procuração do Vértice, para reaproveitar o conceito e, se possível, o componente.
5. Observação de terminologia: na v2.3 eu havia escrito "delegação"; no PeopleFlow o termo é "procuração" (procurador).
