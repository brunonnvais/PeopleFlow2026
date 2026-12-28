# Roteiro — subida do envio de e-mail (NSI-364) na homologação do CT101

> **Rascunho de 28/12/2026. NÃO EXECUTAR.** Nada sobe no CT101 sem ordem do Bruno, e nada é mergeado sem "Pode mergear".
> Homologação real: porta 5090, `/opt/peopleflow`, banco `pf_homolog`, **com dados reais**. Procedimento do servidor:
> `docs/homologacao/publicacao-lustoza.md` (branch `deploy/servidor-lustoza`). `instalar.sh` roda **só** `prisma migrate
> deploy`; nenhum passo mexe no banco por fora.
> **Sem `-f` e sem `--force` em nenhum comando.** No CT101 não há `docker compose` (o cuidado do `-f` é da 8443, que não muda
> aqui). As credenciais do Microsoft 365 são digitadas **pelo Bruno**, direto no servidor: nunca no Git, no chat ou num
> arquivo do computador.

## O que esta versão muda

- O PeopleFlow passa a enviar e-mail pelo **SMTP do Microsoft 365**, do mesmo jeito que o Cadence: `smtp.office365.com`,
  porta 587, STARTTLS, usuário e senha de uma caixa. Sem as variáveis `PF_SMTP_*`, nada muda: a homologação continua sem
  envio e o acesso continua sendo entregue em mãos.
- E-mails: senha provisória do primeiro acesso (e reenvio), "esqueci a senha" e, **novo**, aviso de pendência na Central de
  Interações para quem decide a etapa (e para quem recebeu uma pergunta). O aviso não leva nome, centro de custo nem valor.
- Cada tentativa vai para a trilha de auditoria (para quem, quando, assunto, tipo e resultado; nunca o texto). Falhou: até 5
  tentativas (1, 2, 4 e 8 min); o sistema continua funcionando.
- Tela nova **Sistema › E-mails enviados** (RH e ADMIN): mostra o que não saiu.
- **Migração `20261228090000_situacao_emails_grupos`:** dá "Situação dos e-mails × ver" aos grupos oficiais RH e ADMIN. Só
  acrescenta; não muda pessoas nem outros grupos. Fica registrada em `_prisma_migrations`, não na trilha F37: anotar na
  seção 11 da publicação (como a de 16/12).
- Esta subida leva **toda a `develop`**: além do NSI-364, os PRs #6 a #14, que ainda não estão no CT101 (leitura do RHiD
  desligada, dispensa de ponto, alerta antecipado, kit dos pilotos, decisões de 16/12) e a migração
  `20261216090000_leitura_rhid_grupos`.

## Pré-requisitos

1. "Pode mergear" do Bruno no PR da `feature/envio-email`.
2. **Caixa de envio no Microsoft 365** (pedido ao administrador; detalhes no fim): caixa licenciada, "SMTP autenticado" ligado
   nela, fora do MFA. Sem isso, **não fazer os passos 6 a 8**: a versão sobe sem envio, como hoje.
3. Pacote montado na branch de deploy: `node deploy/servidor/montar-pacote.mjs --versao <commit da develop aprovado>`
   (`dist\servidor\peopleflow-<data>-<commit>.tar.gz` e o `.sha256`).
4. VPN ligada; horário combinado, fora do uso do RH e do DP.

## Passos

1. **Sem uso nos 10 minutos anteriores.** `ssh peopleflow-hmg 'systemctl status peopleflow --no-pager'` e ver a hora da
   última requisição; com senha, `ssh -t peopleflow-hmg 'sudo journalctl -u peopleflow --since "10 min ago" | grep -c
   "\"path\":\"/api/"'` deve dar **0**. Se houver uso, esperar e conferir de novo.
2. **Cópia antes:** `ssh -t peopleflow-hmg 'sudo /opt/peopleflow/backup.sh antes-envio-email'`, depois
   `.\deploy\servidor\baixar-backups.ps1` (o sha256 é conferido). Anotar o nome da cópia: é o ponto de volta.
3. **Enviar e instalar:** `.\deploy\servidor\enviar.ps1 -Pacote dist\servidor\<pacote>.tar.gz` (banco padrão `pf_homolog`;
   o script envia, confere o sha256 e chama `instalar.sh` no servidor).
   - **Verificação:** o log do `migrate deploy` lista `20261216090000_leitura_rhid_grupos` e
     `20261228090000_situacao_emails_grupos`; `/health/live` = 200; a faixa mostra a versão nova.
4. **Conferir sem e-mail ainda:** entrar como ADMIN. **Sistema › E-mails enviados** aparece e diz "O envio de e-mail não
   está ligado neste ambiente". Entrar como RH: o mesmo item aparece. Como DP: não aparece.
5. **Saída para a Microsoft (porta 587):**
   `ssh peopleflow-hmg 'timeout 5 bash -c "</dev/tcp/smtp.office365.com/587" && echo aberta || echo FECHADA'`.
   FECHADA: parar aqui e pedir ao Henrique a saída TCP 587 do CT101 (o Cadence, no 10.108.0.3, já tem).
6. **Credenciais (o Bruno digita, no servidor):**
   1. Cópia do `.env`: `ssh -t peopleflow-hmg 'sudo cp -a /opt/peopleflow/.env /opt/peopleflow/.env.antes-email-$(date +%Y%m%d%H%M)'`.
   2. Editar: `ssh -t peopleflow-hmg 'sudoedit /opt/peopleflow/.env'` e preencher (o resto do arquivo não muda):

      ```
      PF_SMTP_HOST=smtp.office365.com
      PF_SMTP_PORT=587
      PF_SMTP_SECURITY=starttls
      PF_SMTP_USER=<a caixa de envio, e-mail completo>
      PF_SMTP_PASSWORD=<a senha dessa caixa>
      PF_SMTP_FROM="PeopleFlow (não responda) <a MESMA caixa de PF_SMTP_USER>"
      ```

      O endereço de `PF_SMTP_FROM` diferente da caixa de `PF_SMTP_USER` faz o servidor **não subir** (de propósito: a
      Microsoft recusaria todo envio com `SendAsDenied`).
   3. `ssh -t peopleflow-hmg 'sudo systemctl restart peopleflow'` e conferir `/health/live` = 200. Não subiu: ver a última
      linha de `sudo journalctl -u peopleflow -n 20` (diz a variável, nunca a senha), corrigir ou voltar a cópia do `.env` e
      reiniciar.
7. **Teste com a caixa do próprio Bruno** (nenhum outro destinatário): na tela de login, **Esqueci a senha** com o login do
   Bruno. Deve chegar "PeopleFlow: criar uma nova senha", remetente "PeopleFlow (não responda)". Em **E-mails enviados**: a
   linha "Esqueci a senha", "Entregue", 1 tentativa. Se ficar "Aguardando (não saiu)" com motivo `EAUTH 535`: a caixa está
   sem "SMTP autenticado" ou com MFA (pedido ao administrador); `SendAsDenied` não deve acontecer (o passo 6 já recusa).
   Não usar a senha nova: o link pode ser ignorado (a senha atual continua valendo).
8. **Aviso da Central:** a partir daqui, cada pedido novo na Central gera e-mail para quem decide. Avisar RH, DP e Diretoria
   que vão começar a receber "há uma pendência para você na Central de Interações".
9. **Cópia depois:** `ssh -t peopleflow-hmg 'sudo /opt/peopleflow/backup.sh depois-envio-email'` e `baixar-backups.ps1`.
10. Anotar na seção 11 da publicação: hora, versão, cópias antes e depois, que o envio foi ligado (sem o endereço da caixa
    nem a senha) e o resultado do passo 7 (só "entregue" ou o código do motivo).

## Voltar atrás

- **Só desligar o envio** (o mais simples): voltar a cópia do `.env` do passo 6.1 (ou apagar as linhas `PF_SMTP_*`) e
  reiniciar. O resto da versão continua; os e-mails que estavam na fila ficam "Aguardando" e não saem.
- **Só a aplicação:** instalar o pacote anterior (`checkpoint/1.3.0`, em `/opt/peopleflow/releases/`). A permissão "Situação
  dos e-mails" fica no banco, sem uso.
- **Aplicação e banco** (só com ordem do Bruno): restaurar a cópia do passo 2, como na seção 4 da publicação. Tudo o que foi
  lançado depois dela se perde.

## O que pedir ao administrador do Microsoft 365

(Igual ao que o Cadence pediu em `cadence-deploy/DEPLOY.md`.)

1. **Uma caixa postal licenciada** para o envio. Caixa compartilhada sem licença não autentica por SMTP. Sugestão: uma caixa
   própria do PeopleFlow (ex.: `peopleflow-nao-responda@…`); dá para usar a mesma do Cadence, com os cuidados da seção abaixo.
2. **Ligar o "SMTP autenticado"** nessa caixa (vem desligado no locatário e na caixa).
3. **Tirar essa caixa do MFA** (exclusão no Acesso Condicional): com MFA, a autenticação SMTP é recusada com o erro `535`.
4. **Prazo da Microsoft:** a autenticação básica no SMTP passa a vir **desligada por padrão** no fim de dezembro de 2026; o
   administrador pode religar. Quem administra o locatário precisa saber que o PeopleFlow (e o Cadence) dependem disso.
   Se um dia não puder mais religar, a saída é OAuth no SMTP ou Graph API (mudança no adaptador `smtp-transport.js`).

### Usar a mesma caixa do Cadence?

Dá: basta repetir no `.env` do PeopleFlow o mesmo `PF_SMTP_USER` e a mesma senha, com `PF_SMTP_FROM` = essa caixa (o nome
pode ser "PeopleFlow (não responda)"). Cuidados: uma troca de senha da caixa para os dois sistemas ao mesmo tempo; um
vazamento num servidor expõe os dois; o limite de envio da caixa no Microsoft 365 é dividido; o destinatário vê o mesmo
endereço para os dois sistemas. Para a homologação, serve; para produção, uma caixa própria é melhor.
