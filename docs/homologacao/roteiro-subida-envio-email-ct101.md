# Roteiro — subida do envio de e-mail (NSI-364) na homologação do CT101

> **Rascunho de 28/12/2026. NÃO EXECUTAR.** Nada sobe no CT101 sem ordem do Bruno, e nada é mergeado sem "Pode mergear".
> Homologação real: porta 5090, `/opt/peopleflow`, banco `pf_homolog`, **com dados reais**. Procedimento do servidor:
> `docs/homologacao/publicacao-lustoza.md` (branch `deploy/servidor-lustoza`). `instalar.sh` roda **só** `prisma migrate
> deploy`; nenhum passo mexe no banco por fora.
> **Sem `-f` e sem `--force` em nenhum comando.** No CT101 não há `docker compose` (o cuidado do `-f` é da 8443, que não muda
> aqui). Segredos (do aplicativo ou da caixa) são digitados **pelo Bruno**, direto no servidor: nunca no Git, no chat ou num
> arquivo do computador.

## Duas formas de envio — escolha por `PF_EMAIL_MODO`

| | **Graph (recomendado)** — `PF_EMAIL_MODO=graph` | SMTP (alternativa) — `PF_EMAIL_MODO=smtp` |
|---|---|---|
| Como | API do Microsoft 365 (`sendMail`), autenticação de **aplicativo** | `smtp.office365.com:587`, usuário e senha de uma caixa (como o Cadence hoje) |
| Caixa | Pode ser **compartilhada** (sem licença) | Licenciada |
| MFA | **Ninguém sai do MFA**: não há senha de pessoa | A caixa precisa ficar fora do MFA |
| Alcance | Mail.Send restrito **a uma caixa** pela política de acesso do Exchange | A senha da caixa dá acesso a tudo da caixa |
| Prazo da Microsoft | Não depende da autenticação básica | A autenticação básica no SMTP passa a vir **desligada por padrão** no fim de 12/2026 (religável) |
| Saída do CT101 | HTTPS 443 para `login.microsoftonline.com` e `graph.microsoft.com` | TCP 587 para `smtp.office365.com` |
| Segredo | Segredo do aplicativo, **com validade** (anotar a data de troca) | Senha da caixa |

**Terceira opção, como o Cadence (D-307, 29/12): servidor de e-mail do Grupo** (`PF_EMAIL_MODO=smtp`). Ele usa um certificado
vencido, emitido para `localhost`, e só aceita a cifra antiga (DH de 1024 bits). Por isso:
- `PF_SMTP_CERT_SHA256` fixa o certificado pela impressão digital, conferida **depois de cifrar e antes de mandar a senha**.
  Se não conferir, nada é enviado e o motivo é `ECERTFIXO`. Servidor sem STARTTLS também é recusado (`ESTARTTLS`).
- `PF_SMTP_TLS_LEGADO=sim` aceita a cifra antiga e só vale junto com o certificado fixado.
- `PF_SMTP_REPLY_TO` (opcional) manda as respostas para outro endereço, por exemplo a fila da T.I.

```
PF_EMAIL_MODO=smtp
PF_SMTP_HOST=<servidor de e-mail do Grupo>
PF_SMTP_PORT=587
PF_SMTP_SECURITY=starttls
PF_SMTP_USER=<a conta de envio>
PF_SMTP_PASSWORD=<a senha dela>
PF_SMTP_FROM="PeopleFlow — Grupo Serbom <a conta de envio>"
PF_SMTP_CERT_SHA256=<impressão digital SHA-256 do certificado do servidor>
PF_SMTP_TLS_LEGADO=sim
PF_SMTP_REPLY_TO=<a fila da T.I., quando for informada>
```

Para obter a impressão digital do certificado, sem senha: `openssl s_client -starttls smtp -connect <servidor>:587 -cipher
'DEFAULT:@SECLEVEL=1' </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256`. A conta de envio e o remetente ainda
dependem da infra: o oficial é `nao-responder@gruposerbom.com.br` (decisão do Bruno de 29/12). Não usar a conta "site".

As três formas usam a mesma caixa de saída, a mesma trava, as mesmas 5 tentativas, a mesma trilha e a mesma tela "E-mails enviados".

## O que esta versão muda

- O PeopleFlow passa a enviar e-mail pelo Microsoft 365, por Graph ou por SMTP. Sem `PF_GRAPH_*`/`PF_SMTP_*`, nada muda: a
  homologação continua sem envio e o acesso continua sendo entregue em mãos.
- E-mails: senha provisória do primeiro acesso (e reenvio), "esqueci a senha" e, **novo**, aviso de pendência na Central de
  Interações para quem decide a etapa (e para quem recebeu uma pergunta). O aviso não leva nome, centro de custo nem valor.
- Cada tentativa vai para a trilha de auditoria (para quem, quando, assunto, tipo e resultado; nunca o texto). Falhou: até 5
  tentativas (1, 2, 4 e 8 min); o sistema continua funcionando.
- Tela nova **Sistema › E-mails enviados** (RH e ADMIN): mostra o que não saiu.
- **Migração `20261228090000_situacao_emails_grupos`:** dá "Situação dos e-mails × ver" aos grupos oficiais RH e ADMIN. Só
  acrescenta; não muda pessoas nem outros grupos. Fica registrada em `_prisma_migrations`, não na trilha F37: anotar na
  seção 11 da publicação (como a de 16/12).
- Esta subida leva **toda a `develop`**: além do NSI-364, os PRs #6 a #14 (tabela no PR #15), com a migração
  `20261216090000_leitura_rhid_grupos`.

## Pré-requisitos

1. "Pode mergear" do Bruno no PR #15.
2. **Microsoft 365 pronto** para a forma escolhida (seções "Graph" ou "SMTP" no fim). Sem isso, **não fazer os passos 5 a
   8**: a versão sobe sem envio, como hoje.
3. Pacote montado na branch de deploy: `node deploy/servidor/montar-pacote.mjs --versao <commit da develop aprovado>`.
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
   está ligado neste ambiente". Como RH: o mesmo item aparece. Como DP: não aparece.
5. **Saída do CT101 para a Microsoft:**
   - Graph: `ssh peopleflow-hmg 'for h in login.microsoftonline.com graph.microsoft.com; do timeout 5 bash -c "</dev/tcp/$h/443" && echo "$h aberta" || echo "$h FECHADA"; done'`
   - SMTP: `ssh peopleflow-hmg 'timeout 5 bash -c "</dev/tcp/smtp.office365.com/587" && echo aberta || echo FECHADA'`
   - FECHADA: parar e pedir a saída ao Henrique.
6. **Variáveis (o Bruno digita, no servidor):**
   1. Cópia do `.env`: `ssh -t peopleflow-hmg 'sudo cp -a /opt/peopleflow/.env /opt/peopleflow/.env.antes-email-$(date +%Y%m%d%H%M)'`.
   2. Editar: `ssh -t peopleflow-hmg 'sudoedit /opt/peopleflow/.env'` e preencher **um** dos blocos (o resto do arquivo não
      muda; o outro bloco fica vazio — os dois juntos, o servidor não sobe):

      **Graph (recomendado)**
      ```
      PF_EMAIL_MODO=graph
      PF_GRAPH_TENANT_ID=<ID do locatário (GUID) ou o domínio>
      PF_GRAPH_CLIENT_ID=<ID do aplicativo (GUID)>
      PF_GRAPH_CLIENT_SECRET=<o segredo do aplicativo>
      PF_GRAPH_REMETENTE=<a caixa liberada pela política, e-mail completo>
      ```

      **SMTP (alternativa)**
      ```
      PF_EMAIL_MODO=smtp
      PF_SMTP_HOST=smtp.office365.com
      PF_SMTP_PORT=587
      PF_SMTP_SECURITY=starttls
      PF_SMTP_USER=<a caixa de envio, e-mail completo>
      PF_SMTP_PASSWORD=<a senha dessa caixa>
      PF_SMTP_FROM="PeopleFlow (não responda) <a MESMA caixa de PF_SMTP_USER>"
      ```
   3. `ssh -t peopleflow-hmg 'sudo systemctl restart peopleflow'` e conferir `/health/live` = 200. Não subiu: ver a última
      linha de `sudo journalctl -u peopleflow -n 20` (diz a variável, nunca o segredo), corrigir ou voltar a cópia do `.env` e
      reiniciar.
7. **Teste com a caixa do próprio Bruno** (nenhum outro destinatário): na tela de login, **Esqueci a senha** com o login do
   Bruno. Deve chegar "PeopleFlow: criar uma nova senha". Em **E-mails enviados**: "Esqueci a senha", "Entregue", 1
   tentativa. Se ficar "Aguardando (não saiu)", o motivo diz o que fazer:

   | Motivo | O que é |
   |---|---|
   | `GRAPH_TOKEN 401 invalid_client` | segredo errado ou vencido (gerar outro no aplicativo) |
   | `GRAPH_TOKEN 400 …` | tenant ou client id errado |
   | `GRAPH 403 ErrorAccessDenied` | a caixa não está na política de acesso, ou falta o consentimento do administrador (a política pode levar até 1 hora para valer) |
   | `GRAPH 404 …` | a caixa de `PF_GRAPH_REMETENTE` não existe |
   | `EAUTH 535` (SMTP) | caixa sem "SMTP autenticado" ou com MFA |
   | `ECERTFIXO` (servidor do Grupo) | o certificado do servidor mudou: conferir a impressão digital de novo |
   | `ESTARTTLS` (servidor do Grupo) | o servidor não cifrou a conexão: a senha não foi enviada |
   | `ETIMEDOUT`/`ECONNREFUSED` | saída do CT101 fechada (passo 5) |

   Não usar o link: a senha atual continua valendo.
8. **Aviso da Central:** a partir daqui, cada pedido novo na Central gera e-mail para quem decide. Avisar RH, DP e Diretoria.
9. **Cópia depois:** `ssh -t peopleflow-hmg 'sudo /opt/peopleflow/backup.sh depois-envio-email'` e `baixar-backups.ps1`.
10. Anotar na seção 11 da publicação: hora, versão, cópias antes e depois, a forma ligada (graph ou smtp; sem endereço nem
    segredo), a **data de validade do segredo** (Graph) e o resultado do passo 7 (só "entregue" ou o código do motivo).

## Voltar atrás

- **Só desligar o envio** (o mais simples): voltar a cópia do `.env` do passo 6.1 e reiniciar. Os e-mails da fila ficam
  "Aguardando" e não saem.
- **Trocar Graph por SMTP** (ou o contrário): trocar o bloco no `.env` e reiniciar. A fila continua; o que estava aguardando
  sai pela forma nova.
- **Só a aplicação:** instalar o pacote anterior (`checkpoint/1.3.0`, em `/opt/peopleflow/releases/`). A permissão "Situação
  dos e-mails" fica no banco, sem uso.
- **Aplicação e banco** (só com ordem do Bruno): restaurar a cópia do passo 2, como na seção 4 da publicação.

## Graph — passo a passo para o administrador do Microsoft 365 (recomendado)

Ninguém sai do MFA: o PeopleFlow entra como **aplicativo**, não como pessoa, e só consegue enviar pela caixa liberada.

1. **Caixa de envio.** No Centro de administração do Exchange, criar uma **caixa compartilhada** (não precisa de licença nem
   de senha), ex.: `peopleflow-nao-responda@<domínio>`, com o nome de exibição **"PeopleFlow (não responda)"** (é o nome que
   o destinatário vê). Opcional: em "Respostas automáticas", uma mensagem dizendo que a caixa não é lida.
2. **Grupo da política.** Criar um **grupo de segurança habilitado para e-mail** só com essa caixa (ex.:
   `peopleflow-envio@<domínio>`), oculto da lista de endereços. Ele define a única caixa que o aplicativo alcança.
3. **Registrar o aplicativo** no Entra ID (portal.azure.com › Microsoft Entra ID › Registros de aplicativo › Novo registro):
   nome "PeopleFlow — envio de e-mail", "Somente contas deste diretório", sem URI de redirecionamento. Anotar o **ID do
   aplicativo (cliente)** e o **ID do diretório (locatário)** — vão para o Bruno.
4. **Permissão.** Em "Permissões de API": Adicionar › Microsoft Graph › **Permissões de aplicativo** › **Mail.Send**. Clicar
   em **"Conceder consentimento do administrador"**. Não adicionar nenhuma outra permissão (nem Mail.Read).
5. **Restringir à caixa** (sem isso, Mail.Send de aplicativo vale para **todas** as caixas do locatário). No PowerShell do
   Exchange Online (`Connect-ExchangeOnline`, com a conta de administrador e o MFA dele):

   ```powershell
   New-ApplicationAccessPolicy -AppId <ID do aplicativo> -PolicyScopeGroupId peopleflow-envio@<domínio> `
     -AccessRight RestrictAccess -Description "PeopleFlow: só envia pela caixa não responda"
   Test-ApplicationAccessPolicy -Identity peopleflow-nao-responda@<domínio> -AppId <ID do aplicativo>   # deve dar Granted
   Test-ApplicationAccessPolicy -Identity <qualquer outra caixa> -AppId <ID do aplicativo>              # deve dar Denied
   ```

   A política pode levar até 1 hora para valer. (A Microsoft também oferece o "RBAC para aplicativos" do Exchange, que faz a
   mesma restrição; qualquer um dos dois serve — o importante é o `Test-…` dar Denied para outra caixa.)
6. **Segredo.** Em "Certificados e segredos" › Novo segredo do cliente, descrição "PeopleFlow CT101", validade de até 24
   meses. **Copiar o valor na hora** (ele só aparece uma vez) e entregar ao Bruno por um canal seguro (nunca por e-mail nem
   chat). Anotar a **data de validade**: antes dela, gerar outro, o Bruno troca no `.env` e reinicia.
7. **Conferir SPF e DKIM do domínio** (o e-mail sai de dentro do Microsoft 365, como o do Outlook): o SPF do domínio já deve
   ter `include:spf.protection.outlook.com`; o DKIM do domínio deve estar **habilitado** no Defender (Políticas › DKIM). Se o
   DKIM estiver desligado, habilitar exige publicar dois CNAMEs no DNS público (quem cuida do DNS). DMARC é recomendado,
   não obrigatório para começar.
8. Entregar ao Bruno: ID do locatário, ID do aplicativo, o endereço da caixa, o segredo (canal seguro) e a validade dele.

## SMTP — o que pedir ao administrador (alternativa)

(Igual ao que o Cadence pediu em `cadence-deploy/DEPLOY.md`.)

1. **Uma caixa postal licenciada** para o envio. Caixa compartilhada sem licença não autentica por SMTP.
2. **Ligar o "SMTP autenticado"** nessa caixa (vem desligado no locatário e na caixa).
3. **Tirar essa caixa do MFA** (exclusão no Acesso Condicional): com MFA, a autenticação SMTP é recusada com o erro `535`.
4. **Prazo da Microsoft:** a autenticação básica no SMTP passa a vir desligada por padrão no fim de dezembro de 2026; o
   administrador pode religar. Por isso o Graph é o recomendado.

### Usar a mesma caixa do Cadence?

- **Graph:** cada sistema deve ter o **seu** aplicativo e o seu segredo; a caixa pode até ser a mesma (as duas políticas
  apontam para o mesmo grupo), mas o destinatário veria o mesmo remetente para os dois sistemas. Melhor uma caixa por sistema.
- **SMTP:** dá, repetindo usuário e senha; os dois sistemas passam a dividir a senha (troca e vazamento afetam os dois) e o
  limite de envio da caixa. Serve para a homologação; para produção, uma caixa própria.
