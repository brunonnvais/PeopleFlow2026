# b5 — Usuários: login pelo e-mail, senha e acesso (35, v2.4 6.6; D53)

Plano curto. Item 4 da entrega 1.0 com dados reais. Base: main em `2fbbd74` (b1 aprovado).

## O que entra
- **Cadastro de usuários pelo TI** (L1 [DEF]): tela "Usuários" (ADMIN: "Usuários × ver/criar/editar"). Criar usuário
  (e-mail corporativo, grupos e, opcionalmente, o colaborador vinculado) **passa pela fila do b1**: quem criou não aprova.
  Grupos com salário ou o Gestor de área → "acesso sensível" (P-93); os demais → RH (P-94). Inativar e reativar e trocar
  o vínculo também passam pela fila. **Inativar derruba a sessão na próxima requisição.**
- **Login pelo e-mail corporativo** (L2 [DEF]), sem diferenciar maiúsculas. Os usuários fictícios de desenvolvimento e
  dos testes mantêm os logins de teste (`dp.ficticio` etc.); todo usuário criado pela tela usa e-mail.
- **Senha provisória** (L3, L4 [DEF]): gerada só quando o pedido é aprovado (nunca fica no pedido nem na trilha), enviada
  por e-mail com o link de acesso. **Validade curta** (L3 [PROPOSTA] adotada): 24 h (P-95). No primeiro acesso, a troca é
  obrigatória e **o sistema não deixa navegar antes de trocar** (o servidor recusa as demais chamadas).
- **Política de senha** (L6 [DEF]; 12 caracteres = [PROPOSTA] adotada): de 12 a 200 caracteres, com maiúscula,
  minúscula, número e caractere especial; não pode conter a parte do e-mail antes do "@" nem repetir as **5 últimas**
  senhas (P-96). **Troca obrigatória a cada 90 dias** (L7 [DEF]): vencida, o login leva direto à troca.
- **"Esqueci a senha"** (L5 [DEF]): link de **uso único**, válido por **30 minutos** (P-95), guardado só como hash; a
  mensagem é sempre a mesma, exista ou não o e-mail; **limite de tentativas** por origem e por e-mail; redefinir encerra
  todas as sessões do usuário.
- **Envio de e-mail atrás de uma interface** (D53): em desenvolvimento e teste, os e-mails vão para uma **caixa de saída**
  no banco, visível só para o ADMIN na tela "Ferramentas de teste". Nos demais ambientes não há envio até o serviço do TI
  ser ligado: criar usuário fica indisponível (falha fechada) e o "esqueci a senha" responde igual, sem enviar.
- **Data simulada só em desenvolvimento e teste** (ADMIN, "Ferramentas de teste"): avança o relógio das regras de senha
  (90 dias, validade da provisória e do link), para testar a expiração sem esperar. Não afeta a trilha nem as sessões.
- **Vínculo do usuário ao cadastro do colaborador** (L8 [DEF]): o ADMIN escolhe o colaborador pela busca da lista
  (nome, matrícula); o vínculo é a linha do cadastro, cuja chave é CPF + empresa (D55). O ADMIN não digita nem vê o CPF
  (mascarado, P-83): digitar o CPF faria da tela um jeito de descobrir quais CPFs estão cadastrados. Um usuário por
  colaborador.

## Fora deste item
Segundo fator (L9 [PROPOSTA]); o serviço de e-mail real do TI (só a interface); usuário vendo os próprios dados
("Meu Perfil", entrega futura).

## Decisões provisórias (registradas em `../decisoes-em-aberto.md`)
| ID | Decisão | Por quê |
|---|---|---|
| P-95 | Senha provisória vale 24 h; link de "esqueci a senha" vale 30 min e é de uso único | L3 diz "validade curta" sem número |
| P-96 | Senha não repete as 5 últimas nem contém a parte do e-mail antes do "@" | L6 pede "senha forte"; evita trocar e voltar à mesma a cada 90 dias |
| P-97 | Criar, inativar/reativar usuário e trocar o vínculo passam pela fila: grupo sensível → acesso sensível; o resto → RH | D10 (toda alteração), S5/S9 e P-94 |
| P-98 | Vínculo pelo colaborador escolhido na lista (chave CPF + empresa por trás), sem o ADMIN digitar o CPF | L8 + P-83 (CPF restrito) |

## Testes
Unidade: política de senha, histórico, provisória e expiração (relógio injetado), bloqueio antes da troca, "esqueci a
senha" (mensagem única, uso único, validade, limite), criação pela fila (quem criou não aprova; senha só na aprovação),
inativação derruba a sessão, vínculo sem CPF para o ADMIN. HTTP e integração em MySQL. E2E: primeiro acesso, troca
obrigatória, esqueci a senha pela caixa de saída, expiração com data simulada.

## O que mudou na execução (15/10/2026)
- **Histórico de senhas** = a senha atual + as 4 anteriores (as 5 últimas, P-96). A senha provisória entra no histórico.
- **Fora de desenvolvimento/teste** as rotas `/api/dev/*` não existem (404; escrita: 405) e o item "Ferramentas de teste"
  some do menu mesmo para o ADMIN; criar usuário responde 503 até o serviço de e-mail do TI (D53).
- **A tela reage à sessão encerrada e à troca obrigatória no meio do uso**: qualquer resposta 401 leva ao login, e 403
  "troca-de-senha" (provisória ou 90 dias) leva à tela de troca. O menu some enquanto a troca está pendente.
- **Login**: rótulo "Usuário (e-mail corporativo)" e link "Esqueci a senha"; avisos de "senha criada" e de provisória
  vencida aparecem na própria tela de login. O menu ganhou "Trocar senha" (no cabeçalho, apertava o nome no celular).
- **Usuários sem exportação** (não pedida em L1); a lista segue o grid padrão (F38) e vira cartões no celular.
- **Testes**: unidade (b5-users, http-users), integração em MySQL (`users-http`: fluxo completo e produção sem
  `/api/dev`), E2E no Edge (`b5-usuarios.spec.js`, os 6 pontos do roteiro de QA).

## Correções do QA (16/10/2026, entregues junto com o b3+b4)
- **"Esqueci a senha" com o limite de tentativas**: passado o limite, a resposta é **429 "Muitas tentativas"** para
  qualquer e-mail (não revela se o e-mail existe) e nenhum e-mail é gerado. Antes do limite, a resposta é sempre a mesma
  mensagem (202). O roteiro anterior dizia que o limite mantinha a mesma mensagem: estava errado.
- "Inativar usuário" pede confirmação no mesmo diálogo das outras inativações (foco em Cancelar; Esc cancela).
- Troca de senha: o resumo diz "A nova senha não atende a N regras:" quando os erros são da nova senha.
- Redefinir senha: link usado ou vencido mostra "inválido, já foi usado ou venceu" ao abrir a página, sem o formulário
  (`POST /api/senha/redefinir/verificar`, que não gasta o link e conta no mesmo limite de tentativas).
