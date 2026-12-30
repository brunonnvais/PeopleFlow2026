# Roteiro curto — testar o envio de e-mail (NSI-364) na instância dos pilotos

> **Para o Bruno.** Instância dos pilotos no CT101 (porta 5091, banco `pf_homolog_pilotos`), com o **SMTP de teste**
> (Mailpit, V-9): ele guarda os e-mails e **não entrega nada para fora**. Só pessoas e e-mails fictícios (`@exemplo.invalid`).
> Pré-requisitos: o PR da `feature/envio-email` mergeado com o seu "Pode mergear"; o pacote instalado nos pilotos (seções 1
> e 2 de `roteiro-subida-pilotos-onda2.md`, com o seu "pode publicar"); o SMTP de teste instalado (seção 4 do mesmo roteiro).

## Antes

1. Abrir o túnel, numa janela que fica aberta: `ssh -N -L 8028:127.0.0.1:8026 peopleflow-hmg`.
2. Abrir **http://localhost:8028** (a caixa do Mailpit). Anotar quantos e-mails já há.
3. Entrar nos pilotos como o administrador da instância.

## Passos

| # | O que fazer | O que deve acontecer | OK? |
|---|---|---|---|
| 1 | **Usuários › Novo usuário**: e-mail `teste.envio1@exemplo.invalid`, grupo DP. Enviar | "Enviado para aprovação" | ☐ |
| 2 | Conferir no Mailpit | Chega **um aviso** "PeopleFlow: há uma pendência para você na Central de Interações" para quem aprova acesso sensível (só se o login dessa pessoa for um e-mail). O texto **não** diz de quem é o pedido; tem o link `/aprovacoes` e "Este e-mail é automático: não responda." | ☐ |
| 3 | Quem aprova entra e **aprova** o pedido | A tela diz que o e-mail de acesso foi **enviado** | ☐ |
| 4 | Conferir no Mailpit | Chega "Seu acesso ao PeopleFlow" para `teste.envio1@…`, com a senha provisória. Remetente: o `PF_SMTP_FROM` dos pilotos | ☐ |
| 5 | Sair. Na tela de login, **Esqueci a senha** com `teste.envio1@exemplo.invalid` | Mensagem padrão (não diz se o e-mail existe) | ☐ |
| 6 | Conferir no Mailpit | Chega "PeopleFlow: criar uma nova senha", com o link | ☐ |
| 7 | Entrar com um usuário do **RH**. Menu **Sistema › E-mails enviados** | Lista os e-mails dos passos 2, 4 e 6: para quem, quando, tipo, "Entregue". **Sem** o texto do e-mail | ☐ |
| 8 | Entrar com um usuário do **DP** | O item "E-mails enviados" **não** aparece no menu | ☐ |
| 9 | **Falha de envio** (precisa de senha no CT101): `ssh -t peopleflow-hmg 'sudo systemctl stop mailpit-pilotos'`. Repetir o passo 5 com o mesmo e-mail | A tela responde normalmente: **o sistema continua funcionando** | ☐ |
| 10 | Como RH, em **E-mails enviados** | Aparece o aviso "1 e-mail não saiu"; a linha fica marcada, situação "Aguardando (não saiu)", motivo com um código (ex.: `ESOCKET`) | ☐ |
| 11 | Religar: `ssh -t peopleflow-hmg 'sudo systemctl start mailpit-pilotos'`. Esperar até **2 minutos** (nova tentativa) | O e-mail chega no Mailpit; em E-mails enviados, "Entregue" com 2 tentativas | ☐ |

## Depois

- Nada a apagar: os usuários de teste ficam na instância dos pilotos (sem dado real). Se quiser, inative-os pela tela.
- Cada tentativa fica na trilha de auditoria (para quem, quando, assunto, tipo e resultado; nunca o texto). Não há tela geral
  da trilha: a conferência dela é pelo teste automático `NSI364-TC-050` a `053`.
- Se algum passo falhar, anotar o número do passo e o que apareceu, **sem** copiar senha nem link.
