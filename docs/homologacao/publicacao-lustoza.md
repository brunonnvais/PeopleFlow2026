# Homologação do PeopleFlow no servidor da Lustoza (CT101)

Plano de 01/12/2026, etapa 1: levantamento e plano. **Nada foi instalado nem mudado no CT101, na 8443 ou no CT100.**

- **Branch:** `deploy/servidor-lustoza`, a partir da `checkpoint/1.2.9-previa-ordenacao` (`c7b8f22`), a versão da 8443.
- **Modelo:** o Cadence no CT100, no repositório `cadence-deploy`, branch `deploy/servidor-lustoza`, arquivos `docs/PUBLICACAO-2026-11.md` e `DEPLOY.md`.
- **A 1.2.10:** sobe depois, já por este processo.

Este documento é para a equipe do PeopleFlow (Bruno) e para o Henrique, nas partes indicadas.

## 1. O servidor

| | |
|---|---|
| Container | **CT101 "PeopleFlow-hmg"**, Ubuntu, sem privilégios, no Proxmox da Lustoza |
| Endereço | `10.108.0.4` (rede da Lustoza), alcançado **pela VPN da Lustoza** |
| Recursos | 1 CPU, 1 GB de memória, 512 MB de swap, 19,5 GB de disco. Se faltar, o Henrique aumenta |
| Acesso de administração | `ssh peopleflow-hmg` (no `~/.ssh/config`: usuário `deploy` e a chave **dedicada** `~/.ssh/id_ed25519_peopleflow`, que não é a do Cadence) |

**Medido em 01/12, pela VPN:**
- **Portas:** só a 22 (SSH) responde. As portas 80, 443, 3000, 3306, 5080, 8080 e 8443 estão fechadas.
- **Login:** nenhuma das chaves entra (`deploy` e `root` recusam). Falta o acesso, que é o primeiro pedido ao Henrique (seção 11).
- **Chaves do servidor**, para conferir com o Henrique antes de aceitar:
  - ED25519 `SHA256:0MUyUFbbfRmzAm/H7cetQBcByDhCYBvjbysdlQWBLDk`
  - ECDSA `SHA256:yAESXDsjcy19I9hKeQcEs09Cj1rWDuKLVaJSDE7ncmI`
  - RSA `SHA256:EEdAR3yzhcfR1Epi2yQx3xZkiLRulXfndiVua8QyJGE`
- **Ainda não medidos**, porque dependem do login: a versão do Ubuntu, a memória e o disco livres, e as saídas para a internet.

**Nada do PeopleFlow fica no CT100 do Cadence**: nem aplicação, nem banco, nem cópias, nem segredos, nem usuários. O CT100 não é tocado.

## 2. Como fica montado (sem Docker, como o Cadence)

```
/opt/peopleflow/
  app/              a aplicação (Node 24) — é o que o systemd executa
  app.anterior/     a versão de antes (voltar = instalar o pacote anterior)
  releases/         pacotes recebidos por scp (os 3 mais novos), com o .sha256 ao lado
  segredos/         backup_key e backup.cnf (root, 700)
  .env              segredos da aplicação (dono peopleflow, 600)
  VERSAO            versão e commit no ar
  instalar.sh  backup.sh  restaurar.sh  conferir-banco.sh  criar-banco.sh  medir-recursos.sh  listar-backups.sh
/var/backups/peopleflow/   cópias cifradas (root, 700), as 14 mais novas
```

| Serviço | O quê |
|---|---|
| `peopleflow.service` | a aplicação, com o usuário `peopleflow` (sem shell), na porta **5090**. Teto de memória: 480 MB; heap do Node: 256 MB |
| `mysql.service` | MySQL **8.4 LTS** (o mesmo ramo da 8443), só em `127.0.0.1` |
| `cron` | a cópia de segurança, todo dia às 02:00, em Brasília |

**Os scripts estão em `deploy/servidor/`.** Os `.sh` foram conferidos com `bash -n`. Os ensaios estão na seção 12.

| Script | Onde roda | Para quê |
|---|---|---|
| `montar-pacote.mjs` + `Dockerfile.pacote` | no meu computador | monta o pacote a partir de um **commit** (git archive), num container Linux, e gera o `.sha256` |
| `enviar.ps1` | no meu computador | monta (ou reaproveita) o pacote, envia por `scp` e chama o `instalar.sh` |
| `primeira-vez.sh` | CT101, com a senha do deploy | chave da Oracle → `preparar-servidor.sh` → (só com o MySQL 8.4 respondendo) `.env` e segredos → `criar-banco.sh` → sudoers. Pode rodar de novo: pula o que já está feito |
| `chave-mysql.sh` | CT101 | baixa a chave do repositório da Oracle (`RPM-GPG-KEY-mysql-2025`), aceita só a impressão digital `BCA4 3417 C3B4 85DD 128E C6D4 B7B3 B788 A8D3 785C` dentro da validade e grava em `/etc/apt/keyrings/mysql.gpg` (`signed-by`). Vencida: **para**. A verificação de assinatura nunca é desligada |
| `preparar-servidor.sh` | CT101 (pelo `primeira-vez.sh`) | fuso de Brasília, MySQL 8.4 (repositório da Oracle), Node 24 (NodeSource), usuário, pastas, systemd e cron |
| `criar-banco.sh` | CT101, uma vez | cria o banco `pf_homolog` e as contas `pf_app` e `pf_backup` (só `localhost`) com as senhas do `.env` |
| `instalar.sh` | CT101 | confere o sha256, roda **só `prisma migrate deploy`**, troca a aplicação, sobe, confere `/health/live` e guarda 3 pacotes |
| `backup.sh` | CT101 (cron e à mão) | cópia cifrada com HMAC, no **mesmo formato da 8443**; guarda as 14 mais novas |
| `restaurar.sh` | CT101 | `testar` (banco temporário, apagado no fim) ou `carregar` (só em banco **vazio**, com o serviço parado e `--confirmo`) |
| `conferir-banco.sh` | CT101, 8443 e cópia local | contagem e sha256 por tabela e um sha256 geral; **nunca mostra dado** |
| `medir-recursos.sh` | CT101 | memória, swap e disco, com aviso acima de 80% |
| `listar-backups.sh` + `baixar-backups.ps1` | CT101 e meu computador | baixa as cópias para `C:\Users\bsnovais\peopleflow-backups\servidor\` e confere o sha256 |
| `copiar-backups-onedrive.ps1` | meu computador | leva as cópias baixadas para a pasta restrita do OneDrive (só as cifradas e o `.hmac`, nunca a chave) e confere o sha256. Não apaga nada (NSI-350, `roteiro-backup-onedrive-e-restauracao.md`) |
| `gerar-env-servidor.ps1` | no meu computador | gera os segredos do CT101 em `~/.segredos/peopleflow-servidor/`, sem mostrar nenhum |
| `sudoers-deploy` | CT101 | o sudo curto do `deploy` |

## 3. Ajustes para 1 GB

- **Nada é compilado no servidor.** O pacote chega pronto (cerca de 90 MB), montado no meu computador sobre a mesma base fixa da imagem da 8443 (Node 24.19.0, Debian 12), com o motor do Prisma para **OpenSSL 3**. A montagem confere o motor e falha se vier o do OpenSSL 1.1, que não existe no Ubuntu 24.04 e impediria o serviço de subir. Isso já aconteceu no primeiro pacote e foi corrigido.
- **MySQL 8.4** (`mysql-peopleflow.cnf`):
  - `innodb_buffer_pool_size=128M`;
  - `performance_schema=OFF`, que economiza perto de 200 MB;
  - `max_connections=30`;
  - tabelas temporárias de 16 a 64 MB;
  - sem log binário;
  - só em `127.0.0.1`.
- **Erro 1038** ("Out of sort memory", de 26/11): a 1.2.9 já ordena só pelo id, e o `sort_buffer_size` é de **2 MB**, oito vezes o padrão. Esse espaço só é reservado na hora de ordenar.
- **Aplicação:** heap de 256 MB, `MemoryHigh=380M` e `MemoryMax=480M`. Se o processo estourar, o systemd o reinicia, mas não derruba o MySQL.
- **Medido no ensaio, em repouso:** MySQL 145 MB e aplicação cerca de 115 MB, cerca de 260 MB juntos.
- **Risco a medir na etapa 2:** o pacote do eSocial chega a até 250 MB e o processamento leva até 15 minutos. Se a memória passar de 80% num pacote real, peço mais ao Henrique (seção 11).
- **Disco:** o banco tem poucos MB; as cópias, cerca de 0,6 MB cada × 14; os pacotes, cerca de 90 MB × 3. Folga grande nos 19,5 GB.

## 4. Como o pacote sobe e como volta

**Subir:**

```powershell
# no meu computador, na pasta wt-deploy-lustoza (ou na branch de deploy)
ssh peopleflow-hmg 'sudo /opt/peopleflow/backup.sh antes-1.2.10'      # cópia ANTES, com rótulo
.\deploy\servidor\baixar-backups.ps1                                   # cópia no meu computador, sha256 conferido
.\deploy\servidor\enviar.ps1 -Versao checkpoint/1.2.10-...            # monta, envia, migra e troca
ssh peopleflow-hmg 'sudo /opt/peopleflow/backup.sh depois-1.2.10'     # cópia DEPOIS
.\deploy\servidor\baixar-backups.ps1
```

Antes de começar: sem uso da tela nos 10 minutos anteriores (`journalctl -u peopleflow --since "10 min ago" | grep '"path":"/api/'`).

**Voltar só o código** (primeira opção; o banco não é tocado):

```bash
ssh peopleflow-hmg 'sudo /opt/peopleflow/instalar.sh /opt/peopleflow/releases/<pacote anterior>.tar.gz'
```

As migrações só acrescentam. Com as novas já aplicadas, o `migrate deploy` do pacote antigo responde "No pending migrations to apply" e a versão anterior volta. Isso é ensaiado na etapa 2, item 10.

**Voltar o banco** (só com ordem do Bruno): parar o serviço, apagar e recriar o `pf_homolog` à mão (com a senha do `deploy`), e depois `restaurar.sh carregar <cópia> --confirmo`.

**Nunca `migrate dev` nem `db push`:** alteram o banco por conta própria a partir do schema.

## 5. Usuários e permissões

| Quem | Como |
|---|---|
| `root` | do Henrique. Não usamos |
| `deploy` | login só por chave (`id_ed25519_peopleflow`). Sudo sem senha **só** para a lista de `sudoers-deploy`: instalar um pacote de `releases/`, cópia, restauração **de teste**, conferência, medição e os cinco verbos do serviço. Para o resto, inclusive `restaurar.sh carregar` e `criar-banco.sh`, digita-se a senha do `deploy` |
| `peopleflow` | usuário de sistema, sem shell e sem senha. Roda a aplicação. Dono do `.env` (600) |
| MySQL `root` | só pelo socket (`auth_socket`), de dentro da máquina |
| MySQL `pf_app@localhost` | a aplicação, com todas as permissões só no `pf_homolog` |
| MySQL `pf_backup@localhost` | a cópia: leitura do `pf_homolog` e o banco temporário da restauração |

## 6. Segredos

- **Onde ficam:** no CT101 e numa cópia em `C:\Users\bsnovais\.segredos\peopleflow-servidor\`. Em lugar nenhum do Git, nunca no chat.
- **No CT101:**
  - `/opt/peopleflow/.env` (dono `peopleflow`, 600);
  - `/opt/peopleflow/segredos/backup_key` e `backup.cnf` (root, 600).
- **Gerados pelo `gerar-env-servidor.ps1`**, que recusa sobrescrever:
  - **novos**: as senhas `pf_app` e `pf_backup` e a assinatura da sessão (`PF_JWT_SECRET`). Consequência: todos entram de novo depois da mudança;
  - **trazidos da 8443**, porque sem eles o dado não abre do outro lado:
    - `cost_key` → `PF_COST_KEY` (custo de pessoal cifrado);
    - `scramble_key` → `PF_SCRAMBLE_KEY` (máscara do salário, AA-17);
    - `backup_key` (a cópia da 8443 só restaura com ela).

    São lidos do volume `pf-homologacao_segredos` por um container descartável, direto para arquivo;
  - **do `.env` da 8443:** `PF_VERTICE_URL`, `PF_VERTICE_CHAVE`, `PF_EMBARALHAR_DADO_REAL` e `PF_MASCARAR_SALARIO`;
  - **do `.env` de desenvolvimento:** `PF_P2P_TOKEN`, só no servidor. A leitura do P2P continua desligada (`PF_P2P_SOURCE` vazio, AK-6).
- **Envio ao CT101** (etapa 2): `scp` para `/tmp`, depois `sudo install -m 600` no lugar certo e o arquivo de `/tmp` apagado. Nenhum valor aparece na tela.

## 7. Cópia de segurança com rotação

- **Quando:** todo dia às 02:00 e antes e depois de cada publicação (com rótulo).
- **Formato:** `mysqldump` consistente → gzip → AES-256 → `.hmac`, igual ao da 8443. Uma cópia da 8443 restaura no CT101 e vice-versa (ensaiado).
- **No servidor:** as **14 mais novas** em `/var/backups/peopleflow/`, por quantidade e não por idade: uma semana sem cópia não apaga as antigas. Uma cópia que falha não ganha o nome final nem apaga nada.
- **No meu computador:** `baixar-backups.ps1` copia para `C:\Users\bsnovais\peopleflow-backups\servidor\` e confere o sha256 de cada uma contra o do servidor.
- **Teste de restauração:** `sudo /opt/peopleflow/restaurar.sh testar <cópia>`, num banco temporário que é apagado no fim.
- **Fora do meu computador (NSI-350):** o `copiar-backups-onedrive.ps1` copia para uma pasta restrita no OneDrive da empresa. A chave da cópia fica guardada em outro lugar. O passo a passo da cópia e do teste de restauração registrado está em `roteiro-backup-onedrive-e-restauracao.md`.

## 8. Endereço público, cookie seguro e acesso pela VPN

**Como funciona:**
1. **TLS:** o HTTPS é feito pelo **firewall da Lustoza** (Henrique), como no Cadence (`openresty`, Let's Encrypt e HSTS). Ele repassa para `http://10.108.0.4:5090`.
2. **DNS:** o nome público é um **CNAME para `lustoza-vpn.ddns.com.br`** (nunca o IP, que é dinâmico), em **dois lugares**:
   - no DNS público (Registro.br);
   - no DNS interno da Serbom (`SRVANG-AD01`, 192.168.1.5).

   Sem o interno, quem está na empresa não acessa. É a lição do Cadence.
3. **A aplicação** recebe `PF_PUBLIC_ORIGIN=https://<nome>`.

**A proteção continua igual:**
- O login só aceita a origem exata (esquema, nome e porta). Qualquer outra, como o IP, o nome da máquina ou o Tailscale, recebe 403. Testado no ensaio: o login vindo de `http://10.108.0.4:5090` dá **403**.
- O cookie é `__Host-pf_session` (Secure, HttpOnly, SameSite=Strict). O navegador o aceita porque fala HTTPS com o firewall; o trecho firewall → CT101 é a rede interna da Lustoza.
- **O PeopleFlow não tem opção "sem HTTPS"**, e não foi criada nenhuma. A homologação recusa subir sem `https://` no endereço (`config.js`).

**Administração pela VPN:** é **SSH** (`ssh peopleflow-hmg`), não a tela.
- **Para usar a tela:** usa-se o endereço público, como todo mundo.
- **Para conferir sem tela:** o `curl` em `127.0.0.1:5090` por dentro do SSH (`/health/live`, `/api/ambiente`).
- **Uma segunda origem para a VPN** (por exemplo `https://10.108.0.4:8443`, com certificado interno) exigiria mudar o código para aceitar uma lista de origens só `https://`. **Não está feito**; seria uma decisão sua.

**Pedidos ao Henrique sobre o firewall:**
- **`PF_TRUST_PROXY`:** é o IP do firewall como o CT101 o vê. Só o `X-Forwarded-For` vindo dele vale. Com isso, os limites por IP do login, hoje desligados por causa do Docker da 8443, podem ser ligados.
- **Porta 5090:** deve aceitar só o firewall (e a VPN, se quiser). Os pedidos estão na seção 11.

## 9. E-mail (SMTP)

- **Hoje:** os e-mails da 8443 caem no **Mailpit**, um servidor de teste local. Ninguém recebe de verdade.
- **No CT101:** o caminho é o do Cadence, autenticando numa caixa do **Microsoft 365** do próprio domínio. O SPF de `serbom.com.br` é `-all` e só autoriza a Microsoft. Enviar direto do servidor cairia no spam ou seria recusado.

```
PF_SMTP_HOST=smtp.office365.com
PF_SMTP_PORT=587
PF_SMTP_SECURITY=starttls
PF_SMTP_USER=<a caixa, e-mail completo>
PF_SMTP_PASSWORD=<a senha dela — só no .env do servidor>
PF_SMTP_FROM="PeopleFlow <a-mesma-caixa@serbom.com.br>"
```

**Do administrador do Microsoft 365:**
1. Uma **caixa licenciada** (sugestão: `peopleflow@serbom.com.br`). A caixa compartilhada sem licença não autentica.
2. **SMTP autenticado ligado** nessa caixa.
3. **Exclusão do MFA** (Acesso Condicional) para ela. Com MFA, o erro é `535`.
4. O `FROM` tem de ser a mesma caixa (`SendAsDenied`).

**Passo do SMTP no CT101 (só depois que a caixa existir; com a senha do deploy, Bruno digita):**

A fila `email_outbox` veio da 8443 na mudança de 02/12. Com SMTP, a 1.2.9 manda ao subir e a cada 30 s tudo o que estiver `pending` (e devolve `sending` a `pending`). Por isso a trava vem **antes** da senha da caixa:

```bash
# do meu computador
scp deploy/servidor/{cancelar-fila-antiga.mjs,peopleflow-trava-fila.conf} peopleflow-srv:/tmp/
# no CT101 (ssh -t peopleflow-srv)
sudo install -m 0755 -o root -g root /tmp/cancelar-fila-antiga.mjs /opt/peopleflow/cancelar-fila-antiga.mjs
sudo install -d -m 0755 /etc/systemd/system/peopleflow.service.d
sudo install -m 0644 -o root -g root /tmp/peopleflow-trava-fila.conf /etc/systemd/system/peopleflow.service.d/trava-fila.conf
sudo systemctl daemon-reload
cd /opt/peopleflow/app && sudo -u peopleflow node --env-file=/opt/peopleflow/.env /opt/peopleflow/cancelar-fila-antiga.mjs --simular
#   só se "pending/sending de antes do corte" for maior que 0, e com o ok do Bruno:
#   ... cancelar-fila-antiga.mjs --confirmo        (pending/sending → superseded, texto apagado; totais antes e depois)
# só então: PF_SMTP_* no /opt/peopleflow/.env e sudo systemctl restart peopleflow
```

A trava (`ExecStartPre … --trava`) roda a cada subida: com SMTP ligado e pendência antiga, **o serviço não sobe** e o motivo fica em `systemctl status peopleflow`. Sem SMTP, passa sem abrir o banco. Os links de recuperação (`password_reset_tokens`) ficam como estão: vencem sozinhos.

Simulação de 02/12 (16h40, pela aplicação, só leitura, na tabela idêntica à do CT101, sha256 `26af112e…`): `sent=22`, 0 com texto guardado, **0 pendentes de antes do corte**. O `--confirmo` não tem o que cancelar hoje; a trava continua valendo para qualquer recarga futura de cópia antiga.

**Do Henrique:** a saída **TCP 587** do CT101 para `smtp.office365.com`. No CT100 ela estava aberta; no CT101 ainda não foi medida.

**Prazo:** a Microsoft desliga por padrão a autenticação básica no SMTP no fim de **dezembro de 2026**. O administrador pode religar, mas é um item com data. A saída definitiva é OAuth no SMTP (mudança de código) ou um serviço de envio num subdomínio próprio.

## 10. Diferenças do PeopleFlow em relação ao Cadence

- **Banco:** MySQL 8.4, não Postgres. A conferência é por contagem e sha256 por tabela, e a restauração tira os `DEFINER` e o `;` do corpo dos gatilhos da trilha, como no teste da 8443. Os gatilhos append-only voltam funcionando (ensaiado).
- **Dados reais de RH** (fichas, DE→PARA, salário e CPF):
  - nada de dado no relatório, só totais e resumos sha256;
  - a cópia é cifrada;
  - os segredos ficam no servidor e no meu cofre local.
- **Origem única e cookie `__Host-` Secure:** ver a seção 8.
- **P2P:** só a chave vai para o `.env` do servidor (seção 6).
- **D2 do Cadence** (data só de dia vira o dia anterior em Brasília): **o PeopleFlow não tem esse defeito.**
  - As datas só de dia (admissão, feriados) viajam como texto `AAAA-MM-DD` e são gravadas em UTC (`T00:00:00.000Z`), dos dois lados.
  - As telas usam `timeZone: 'America/Sao_Paulo'` ou `T12:00:00Z` de propósito.
  - **Condição:** o MySQL tem de ficar em `+00:00`, como na 8443, ou as datas e horas da trilha mudam 3 horas. Isso está no `mysql-peopleflow.cnf` e foi conferido no ensaio.
- **Vértice** (`corp-dev-api.gruposerbom.com.br`, endereço público): precisa responder a partir do CT101.
  - Se o Vértice só aceitar o IP da Serbom, a sincronização dos centros de custo para (o resto do sistema funciona).
  - A primeira medição no CT101, na etapa 2, é essa.
- **Saídas para a internet do CT101:** `repo.mysql.com`, `deb.nodesource.com` e o espelho do Ubuntu (instalação); `smtp.office365.com:587`; o Vértice na 443.

## 11. Mudança dos dados da 8443 para o CT101

**Pré-requisitos:**
- o CT101 preparado (`preparar-servidor.sh` e `criar-banco.sh`), com o banco `pf_homolog` **vazio**;
- os segredos enviados;
- o pacote montado;
- a 8443 **no ar**. Em 01/12 ela estava parada desde 30/11, por volta das 19h. A última cópia automática é de 28/11, 02:00; nas noites de 29 e 30/11 não houve cópia, porque a máquina estava desligada.

| # | Onde | O quê | Prova |
|---|---|---|---|
| 1 | 8443 | Sem uso da tela nos 10 minutos anteriores (log do app) | 0 chamadas `/api/` |
| 2 | 8443 | Cópia **antes**: `copia-agora` e `testar-restauracao` (sem `-f`) | nome do arquivo, HMAC e restauração OK |
| 3 | 8443 | `conferir-banco.sh` dentro do container do banco | tabelas, linhas e sha256 geral **A** |
| 4 | meu computador | Cópia da cópia em `C:\Users\bsnovais\peopleflow-backups\servidor\` | sha256 do arquivo |
| 5 | meu computador | Restaurar a mesma cópia num **MySQL 8.4.11 em Docker**, rodar `conferir-banco.sh` e **apagar** o container e o volume | sha256 geral **igual a A** |
| 6 | CT101 | `scp` da cópia e do `.hmac` para `/tmp` e `sha256sum` | o mesmo sha256 do passo 4 |
| 7 | CT101 | `restaurar.sh testar` e depois `restaurar.sh carregar <cópia> --confirmo` (serviço parado, banco vazio) | sha256 geral **igual a A** |
| 8 | CT101 | `enviar.ps1`: o `migrate deploy` responde "No pending migrations" (a 1.2.9 é a mesma versão) e o serviço sobe | `/health/live` 200 |
| 9 | CT101 | Cópia **depois** (`backup.sh depois-mudanca`) e `baixar-backups.ps1` | sha256 igual nos dois lados |
| 10 | 8443 | Cópia **depois** (o dado não mudou) | igual ao passo 2 |
| 11 | relatório | Contagens antes e depois, lado a lado, só totais | — |

**Regras:**
- **Nada digitado no banco.** O dado só entra pela restauração da cópia.
- **A 8443 fica no ar, sem uso, até o seu aceite do CT101**, para não haver duas bases recebendo dados. Depois do aceite, a 8443 é desligada (sem apagar volume nem cópia). Se o CT101 for recusado, volta-se para a 8443, que continua intacta.
- **Os usuários entram de novo:** a sessão é nova e o endereço muda.

**Tempo:**
- da parada de uso da 8443 ao CT101 liberado: **cerca de 1 hora**, sendo 10 minutos de espera, uns 20 de cópia, conferência, transferência e carga, e 30 de conferência das telas;
- reserva: **1 h 30**.

## 12. Ensaios feitos em 01/12, no meu computador, com dados fictícios

- **Pacote:** montado do commit; motor `debian-openssl-3.0.x`; sem `.env`, testes nem cache; cerca de 90 MB.
- **Ubuntu 24.04.5 + Node 24 + MySQL 8.4.11 com o `mysql-peopleflow.cnf`:**
  - as 24 migrações aplicadas num banco vazio, e a segunda rodada dá "No pending migrations";
  - `/health/live`, `/login` e `/api/ambiente` respondem 200; `/api/colaboradores` sem sessão, 401; login de outra origem, 403;
  - memória em repouso: MySQL 145 MB, aplicação cerca de 115 MB;
  - configuração em vigor: fuso `+00:00`, `performance_schema` OFF, 128 MB de buffer pool, 2 MB de sort, sem log binário, 30 conexões e 127.0.0.1.
- **Cópia → restauração de teste → carga num banco vazio:**
  - o mesmo sha256 geral nos três;
  - o gatilho append-only voltou funcionando;
  - recusou carregar sem `--confirmo`, por cima de um banco com tabelas e uma cópia alterada (HMAC).
- **Achados:**
  - o pino do `openssl` da imagem da 8443 (`deb12u1`) saiu do espelho do Debian. O pacote do servidor usa o `deb12u2`; a imagem Docker da 8443 só monta hoje pelo cache local;
  - o MySQL ignora um `.cnf` gravável por todos. Por isso o `preparar-servidor.sh` instala com modo 644.
- **Limpeza:** os containers e volumes dos ensaios foram apagados; os outros volumes da máquina não foram tocados.

## Registro — chave da Oracle vencida (02/12/2026)

- **Sintoma:** 1ª rodada do `primeira-vez.sh` parou no passo 3/8: `EXPKEYSIG B7B3B788A8D3785C MySQL Release Engineering`, "repository … noble InRelease is not signed". Fuso e pacotes básicos rodaram; `.env`, segredos, banco e sudoers não foram tocados.
- **Causa:** o script baixava `RPM-GPG-KEY-mysql-2023`, que traz a chave com validade até **22/10/2025**. A Oracle renovou a **mesma** chave (impressão digital `BCA43417C3B485DD128EC6D4B7B3B788A8D3785C`) até **23/10/2027** e publicou em `RPM-GPG-KEY-mysql-2025`. Conferido no CT101, sem sudo: o arquivo novo e o `keyserver.ubuntu.com` trazem a mesma impressão digital e a mesma validade, e o `gpgv` dá "Good signature" no `InRelease` de `noble` (de 25/11/2026) com ela.
- **Correção:** `chave-mysql.sh` (impressão digital fixa + validade com folga de 30 dias; vencida ou diferente → para) e `primeira-vez.sh` idempotente, com portão "MySQL 8.4 respondendo" antes de segredos, banco e sudoers.
- **Lembrete:** a chave vence de novo em **23/10/2027**; o script avisa a partir de 23/09/2027.

## Registro — mudança da 8443 para o CT101 (02/12/2026)

Antecipada para a tarde por ordem do Bruno, depois do firewall e do DNS público prontos (o DNS interno do `SRVANG-AD01` ainda não respondia às 16h). Detalhe passo a passo: `roteiro-mudanca-dados-2026-12-02.md`.

- **Endereço:** https://peopleflow-hmg.serbom.com.br → firewall do Henrique (HTTPS, certificado válido) → `10.108.0.4:5090`. Versão `checkpoint/1.2.9-previa-ordenacao`.
- **Sem uso na 8443:** duas leituras com 10 min de intervalo (16h13 e 16h23), as 25 tabelas iguais (5037 linhas, sha256 `4a886e06…`).
- **Cópia antes (8443):** `pf_homolog-20261202-162315` (608K), HMAC e restauração OK; conferida num MySQL descartável (sha256 igual ao banco em uso); mesmo sha256 nos dois lados da transferência.
- **Carga (Bruno, com senha, `carga-0212.sh`):** `restaurar.sh` com `--recriar-instalado`, resultado 25 tabelas, 5037 linhas, `4a886e06…` (igual à 8443).
- **Cópia depois (CT101):** `pf_homolog-20261202-162901-depois-mudanca` (619008 bytes, sha256 `85d802f4…`, HMAC `9c78e4f3…`), baixada para `peopleflow-backups\servidor\` com o mesmo sha256; restauração de teste OK.
- **`PF_TRUST_PROXY=10.210.0.4`:** o IP do proxy do firewall, visto com `ss` no CT101 durante acessos pelo endereço público. Com ele, os limites de login por IP contam o IP de cada pessoa (antes: `loopback`, todos como um IP só).
- **Fila de e-mails herdada:** 22 linhas, todas `sent`, nenhuma com texto, **0 pendentes** (simulação pela aplicação, 16h40). O `cancelar-fila-antiga.mjs` e a trava do `systemd` (`peopleflow-trava-fila.conf`) entram no passo do SMTP (seção 9), antes da senha da caixa. `PF_SMTP_HOST` continua vazio até a caixa `peopleflow@serbom.com.br` existir.
- **Acesso provisório sem e-mail:** `acesso-provisorio.mjs` usa o `resendAccess` da própria aplicação (confere ativo, 1º acesso pendente e grupo; gera a provisória pela política do app; hash, "trocar no 1º acesso", sessões derrubadas e trilha com o autor, origem `resend-access-script`, exceção U-1). A senha vai só para um arquivo 600; nunca na tela, no log nem na trilha. Ensaiado em banco descartável com usuários fictícios. Usado em 02/12 para um usuário da Diretoria (provisória de 24 h); o arquivo foi apagado com `shred` depois da entrega.
- **Memória na hora de testes (16h29–17h30, medição a cada minuto):** pico de **28%** (até 292 MB de 1024 MB, 60 medições sem falha); swap 2 MB; disco 13% (2.4G de 20G). MySQL até 288 MB, app até 63 MB.
- **8443:** antiga, **sem uso**, no ar até a decisão do Bruno (depois do aceite de 04/12). Nada foi apagado lá.

## Registro — publicação da 1.2.10 (15/12/2026, NSI-234)

- **Versão:** `checkpoint/1.2.10-pedidos-tadeu` (commit `64bb8d9`, merge do PR #1 da `feature/pedidos-tadeu-26-11` na `develop`). Pacote `peopleflow-20261215-131259-64bb8d9.tar.gz`.
- **Antes:** lint e prettier corrigidos (`org-chart-routes.js`, 10 arquivos); unit 717/717 e integração 131/131 (duas rodadas); navegador 18/18 (organograma, organograma provisório, gestores e `z-zoom-larguras`).
- **Sem uso:** o deploy não lê o `journalctl` (pede senha); pelo `systemctl status peopleflow`, a última requisição foi às 09:03 e a publicação às 10:12.
- **Cópia antes:** `pf_homolog-20261215-101225-antes-1.2.10.sql.gz.enc` (sha256 `be3e738c…`), baixada pelo `baixar-backups.ps1` com o mesmo sha256.
- **`enviar.ps1`:** aplicou as migrações `20261126120000_provisional_org_chart` e `20261208120000_cost_center_manager_people`. `VERSAO` = `checkpoint/1.2.10-pedidos-tadeu`, commit `64bb8d9`.
- **Saúde:** `/health/live` 200 (pelo `127.0.0.1:5090`; o `/health/ready` não existe); serviço `active`; memória 25%. Login não conferido (sem senha, de propósito).
- **Cópia depois:** `pf_homolog-20261215-101502-depois-1.2.10.sql.gz.enc` (sha256 `3e6bc004…`), baixada com o mesmo sha256.

## Registro — publicação da 1.3.0 adiada (15/12/2026)

- **Pronta:** develop `9bef9b4` (Ondas 2 e 3, PRs #2 a #5): unit 844/844, integração 163/163, navegador 246/246, lint e prettier ok. A tag `checkpoint/1.3.0` não foi criada.
- **Parou na conferência de uso (§4):** às 15:28 houve uma carga da tela de entrada (arquivos da página e pedidos de scripts estranhos, como `/bot-connect.js` e `/licensor.js`, típicos de extensão de navegador ou varredura), sem chamada à API depois. O log não guarda o usuário e o `journalctl` pede senha ao usuário `deploy` (só o `systemctl status`, com as últimas linhas, é liberado). Sem como provar que foi só o Bruno, a publicação espera a confirmação dele. Nenhum backup, envio ou reinício foi feito.
- **Melhoria sugerida:** liberar no sudoers `journalctl -u peopleflow --since` (só leitura) para a conferência dos 15 minutos. Feita no `sudoers-deploy` de 15/12 (comandos fechados `-n 200`, `-n 1000` e `--since today`, das duas unidades); vale depois do `pilotos-primeira-vez.sh`.

### Os pedidos das 15:28 (para o Henrique)

Bruno confirmou às 16h que **não foi uso real**: não houve login nem chamada à API. Os pedidos, pela hora do log (UTC; 15:28 em Brasília):

| Hora (UTC) | Pedido | Resposta |
|---|---|---|
| 18:28:26–29 | arquivos da tela de entrada (`/css/base.css`, `/js/app.js`, `/js/tema.js`, ícones) | 200 |
| 18:28:26–29 | `GET /Assets/js/stutes.js` | 404 |
| 18:28:26–29 | `GET /js/twint_ch.js` | 404 |
| 18:28:26–29 | `GET /static/style/protect/index.js` | 404 |
| 18:28:26–29 | `GET /bot-connect.js` | 404 |
| 18:28:26–29 | `GET /licensor.js` | 404 |

- **IP de origem: não aparece.** A linha de log da aplicação não guarda IP nem usuário. Além disso, todo acesso pelo endereço público chega ao CT101 vindo do proxy do firewall (`10.210.0.4`). O IP de quem pediu só está no log do firewall/openresty do Henrique, em 15/12/2026 entre 15:28:20 e 15:28:35 (Brasília), endereço `peopleflow-hmg.serbom.com.br`.
- **Leitura:** os cinco caminhos com 404 não existem no PeopleFlow. São nomes que aparecem em varreduras automáticas e em extensões de navegador; nada passou da tela de entrada.

## Registro — publicação da 1.3.0 (15/12/2026, 16:04–16:07)

- **Liberação:** Bruno, às 16h ("o acesso das 15:28 não foi uso real"). **Conferência de uso de novo às 16:03:** a última requisição no log continuava a das 15:28, sem login nem API. `conferir-banco.sh pf_homolog` idêntico ao das 15:30 (sha256 geral `e789f048…`): ninguém gravou nada.
- **Versão:** tag anotada `checkpoint/1.3.0` no commit `9bef9b4` (develop depois dos PRs #2 a #5), enviada ao GitHub. Pacote `peopleflow-20261215-190446-9bef9b4.tar.gz`.
- **Cópia antes:** `pf_homolog-20261215-160430-antes-1.3.0.sql.gz.enc` (633.248 bytes, sha256 `36af5c968228ca0c…`), baixada pelo `baixar-backups.ps1` com o mesmo sha256.
- **`enviar.ps1 -Versao checkpoint/1.3.0`:** aplicou as 8 migrações: `20261126090000_p2p_access_events`, `20261208090000_time_punches`, `20261208100000_rhid_read`, `20261208110000_absences`, `20261209090000_time_justifications`, `20261210090000_aej_journal`, `20261211090000_time_clock_exemption` e `20261214090000_grupos_tadeu_10_12`. O primeiro `curl` do `/health/live` falhou porque o serviço ainda estava subindo; o seguinte respondeu.
- **Conferência independente:** `VERSAO` = `checkpoint/1.3.0`, commit `9bef9b4`, montado às 19:05:51Z. `/health/live` 200 nas três tentativas. Serviço `active`, sem linha de erro no `status`. Memória 24% (254 de 1024 MB): peopleflow 53 MB, mysql 263 MB. Disco 14%.
- **Interruptores:** `PF_PONTO_JUSTIFICATIVA_RH` não existe no `.env` do CT101 (`gerar-env-servidor.ps1` não a escreve), então continua **desligada**. A permissão `presence-check-team:create` **não foi dada a nenhum grupo** (nenhuma migração a concede).
- **Banco depois:** 34 migrações registradas. Grupos de 6 para 9 (os novos, `VISUALIZA_SALARIO`, `SEGURANCA` e `GESTAO_PESSOAS`, estão **sem membros**, como planejado). Permissões dos grupos de 148 para 169. 17 vínculos de usuário a grupo. 40 tabelas, 5.403 linhas, sha256 geral `897d66a4…`.
- **Atenção:** a migração dos grupos tirou do `GESTOR` o `salary-team:view` (visão do salário da equipe). Quem precisa disso tem de entrar no `VISUALIZA_SALARIO`, pela tela, com a dupla checagem. O `roteiro-subida-1.3.0` já avisava.
- **Cópia depois:** `pf_homolog-20261215-160711-depois-1.3.0.sql.gz.enc` (635.632 bytes, sha256 `bdbc0571f943a256…`), baixada com o mesmo sha256.

## Ambiente dos pilotos (NSI-237): segunda instância no CT101

**Aprovado pelo Bruno em 15/12/2026, como proposto:** segunda instância no CT101, banco `pf_homolog_pilotos`, porta 5091, **só dados fictícios**.

| | Homologação | Pilotos |
|---|---|---|
| Endereço | `https://peopleflow-hmg.serbom.com.br` | `https://peopleflow-teste.serbom.com.br` (pedido ao Henrique: `docs/pedido-henrique-pilotos.md`) |
| Porta | 5090 | 5091 |
| Banco / conta | `pf_homolog` / `pf_app` | `pf_homolog_pilotos` / `pf_app_pilotos` (só nesse banco) |
| Pasta / usuário de sistema / serviço | `/opt/peopleflow` / `peopleflow` / `peopleflow` | `/opt/peopleflow-pilotos` / `peopleflow-pilotos` / `peopleflow-pilotos` |
| `.env` | dados reais (Vértice, chave do custo, embaralhamento) | gerado no servidor; **nenhuma** chave de dado real (o script recusa); centros de custo do simulador; SMTP e `PF_TRUST_PROXY` copiados da homologação |
| Memória | `MemoryMax=480M` | `MemoryMax=260M`, e cai antes da homologação se faltar memória |
| Cópia diária | 02:00, 14 cópias `pf_homolog-…` | 02:30, 14 cópias `pf_homolog_pilotos-…` (rotação separada) |
| Pacote | `/opt/peopleflow/releases/` | o mesmo; instalar nos pilotos não apaga pacote |

**O que mudou nos scripts (com teste):**
- `backup.sh [banco] [rótulo]`, `instalar.sh <pacote> [banco]` e `conferir-banco.sh <banco>` (este já recebia o banco). Sem o banco, tudo continua como antes (`pf_homolog`). Banco desconhecido é recusado antes de qualquer coisa. O `instalar.sh` confere se o `.env` da instância aponta para o banco e a porta certos.
- `listar-backups.sh` e `baixar-backups.ps1` aceitam as cópias dos dois bancos. `enviar.ps1 -Banco pf_homolog_pilotos`.
- `sudoers-deploy`: serviço dos pilotos, `conferir-banco.sh pf_homolog_pilotos`, `cat /opt/peopleflow-pilotos/VERSAO` e **leitura do `journalctl`** das duas unidades (comandos fechados, sem curinga e sem paginador).
- **Testes:** `deploy/servidor/testes/testar-scripts-servidor.sh` roda os scripts de verdade num container descartável, como root (67 conferências), e `tests/unit/deploy-servidor-pilotos.test.js` faz as conferências estáticas (5).

**O passo com a senha (Bruno, numa janela separada):**
1. Os arquivos já estão no CT101, em `/tmp/pilotos/` (enviados pelo Claude, sem senha).
2. `ssh -t peopleflow-hmg 'sudo bash /tmp/pilotos/pilotos-primeira-vez.sh'` e digitar a senha do `deploy`.
3. O script mostra cada passo (0 e A a H) e termina em "PILOTOS PRONTOS". Nenhum valor de senha aparece. Se parar ("PARADO: …"), nada além do que ele já disse ter feito mudou, e pode rodar de novo.

**Depois (sem senha):** conferir `/health/live` na 5091, `conferir-banco.sh pf_homolog_pilotos` e a cópia dos pilotos baixada com sha256.

**Depois que o Henrique publicar o endereço (com senha, rápido):** o 1º administrador dos pilotos, pelo `criar-primeiro-admin.js` com o `.env` dos pilotos. A senha provisória vale 24 h, por isso só com o endereço no ar.

## Registro — ambiente dos pilotos criado (15/12/2026, 16:46)

- **Passo com senha:** o Bruno rodou o `pilotos-primeira-vez.sh` numa janela própria (a saída ficou em `/tmp/pilotos/saida.txt`, sem senha). Terminou em "PILOTOS PRONTOS", sem nenhum "PARADO". As 34 migrações foram aplicadas no `pf_homolog_pilotos`; versão `checkpoint/1.3.0` (`9bef9b4`), a mesma da homologação.
- **Firewall:** o `ufw` do CT101 está **inativo** (o `systemctl` dizia `active`, mas o `ufw status` diz inativo), então não havia regra a copiar. A 5091 fica como a 5090: responde no `127.0.0.1` e na rede interna/VPN (`10.108.0.4:5091` → 200). O endereço público ainda não existe (DNS sem resposta). O login pelo IP e pela porta é recusado (403, origem diferente de `https://peopleflow-teste.serbom.com.br`), igual à 5090.
- **Banco:** 40 tabelas, 59 linhas: 34 de migrações; 12 centros de custo, 1 sincronização e 12 entradas da trilha, todos do **simulador** (empresas e filiais "Fictícia"; o `.env` dos pilotos não tem chave do Vértice). Pessoas, colaboradores, salários, custo, ponto, P2P, grupos e usuários: **0**. Os grupos oficiais entram com o 1º administrador (`criar-primeiro-admin.js`).
- **Memória com as duas instâncias:** 28% (293 de 1024 MB): peopleflow 50 MB, peopleflow-pilotos 58 MB, mysql 262 MB. Disco 15%.
- **Primeira cópia:** `pf_homolog_pilotos-20261215-165938-primeira-copia.sql.gz.enc` (10.928 bytes, sha256 `a28090d4d017b2dd…`), baixada pelo `baixar-backups.ps1` com o mesmo sha256 (e o `.hmac`).

## Firewall do CT101 (ufw): preparado em 15/12/2026, NÃO ligado

**Hoje:** o `ufw` está **desligado**. As portas 5090 e 5091 respondem a qualquer máquina da rede interna ou da VPN. O login continua protegido pela origem (403 fora do endereço HTTPS).

**O que o `deploy/servidor/firewall-ct101.sh` faz:**
- Libera a 22 só da faixa `--ssh`. Hoje a sessão do Bruno vem de `20.2.0.3`, a interface OpenVPN `/24`, então a faixa é `20.2.0.0/24`.
- Libera a 5090 e a 5091 só do `--proxy` (hoje `10.210.0.4`).
- Nega todo o resto de entrada. A saída continua livre (SMTP, Vértice, apt).
- A conexão já aberta não cai.

**As travas:**
- Recusa ligar se alguma sessão SSH aberta vier de fora da faixa.
- Guarda as regras de hoje.
- **Antes de ligar**, agenda o "desfazer" para daqui a 5 minutos.
- Só o `confirmar`, rodado numa conexão SSH **nova**, cancela o agendamento.
- Sem confirmação, o servidor desliga o ufw e volta as regras de hoje.
- Qualquer erro no meio desfaz na hora.

**Antes de rodar:** confirmar com o Henrique o IP do proxy e a faixa da VPN (`docs/pedido-henrique-pilotos.md`, item 5).

**Como rodar (Bruno, com a senha do deploy):**
1. Janela A: `ssh -t peopleflow-hmg 'sudo bash /tmp/firewall/firewall-ct101.sh ativar --proxy 10.210.0.4 --ssh 20.2.0.0/24'`. Termina em "LIGADO, COM TRAVA" e mostra a hora do desfazer.
2. Janela B, nova, em até 5 minutos: `ssh -t peopleflow-hmg 'sudo /opt/peopleflow/firewall-ct101.sh confirmar'`. Termina em "CONFIRMADO" e mostra o `/health/live` das duas portas.
3. Se a janela B não entrar, não fazer nada: em 5 minutos tudo volta como hoje.
- Depois: `situacao` (regras e trava) ou `desfazer` (volta ao de hoje, à mão).

**Teste:** `bash deploy/servidor/testes/testar-firewall.sh` (no computador do Bruno). Usa ufw e iptables de verdade, em containers numa rede Docker própria: servidor, "proxy", "VPN" e "outra máquina". **33 de 33 conferências passaram em 15/12:**
- o proxy chega na 5090 e na 5091, e não no SSH;
- a VPN abre conexão nova no SSH, e não na 5090;
- a outra máquina não chega em nada;
- a sessão aberta antes continua viva;
- sem confirmar, a trava desliga o ufw e as regras de antes voltam iguais (sha256 do `user.rules`);
- com o `confirmar`, continua ligado depois do prazo;
- sessão SSH de fora da faixa impede ligar.

O teste achou um erro que foi corrigido: a validação da faixa recusaria `20.2.0.0/24`.
