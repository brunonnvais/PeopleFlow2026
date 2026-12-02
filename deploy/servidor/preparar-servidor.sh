#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — preparação do CT101 da Lustoza (roda UMA vez, como root ou com sudo)
#
#   scp deploy/servidor/{preparar-servidor.sh,chave-mysql.sh,mysql-peopleflow.cnf,criar-banco.sh,instalar.sh,backup.sh,restaurar.sh,conferir-banco.sh,medir-recursos.sh,listar-backups.sh} peopleflow-hmg:/tmp/
#   ssh -t peopleflow-hmg 'sudo bash /tmp/preparar-servidor.sh'
#
# Instala o MySQL 8.4 LTS (o mesmo ramo da 8443) e o Node 24, cria o usuário do serviço, as pastas, a unidade do systemd e
# o cron da cópia de segurança. NÃO instala a aplicação (chega pronta pelo enviar.ps1) e NÃO cria o banco: o banco e as
# contas nascem no criar-banco (abaixo), depois que o .env com as senhas novas chegar ao servidor.
# Modelo: o CT100 do Cadence (docs/PUBLICACAO-2026-11.md da cadence-deploy), adaptado para MySQL. Nada é feito no CT100.
# =============================================================================
set -euo pipefail

APP_DIR=/opt/peopleflow
USUARIO=peopleflow
PORTA=5090
BACKUPS=/var/backups/peopleflow

[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }

echo "== 1/8 Fuso horário (logs e cron em Brasília) =="
timedatectl set-timezone America/Sao_Paulo

echo "== 2/8 Pacotes básicos =="
export DEBIAN_FRONTEND=noninteractive
# Segunda rodada: a lista da Oracle já existe; com a chave vencida no lugar, o apt-get update falharia aqui (02/12/2026).
[[ ! -e /etc/apt/sources.list.d/mysql.list ]] || bash "$(dirname "$0")/chave-mysql.sh"
apt-get update -qq
apt-get install -y --no-install-recommends ca-certificates curl gnupg openssl gzip lsb-release

echo "== 3/8 MySQL 8.4 LTS (repositório oficial da Oracle) =="
# O Ubuntu traz o MySQL 8.0; a 8443 roda o 8.4. O mesmo ramo LTS evita surpresa na restauração do dump.
# Chave conferida (impressão digital fixa e validade) e lista sempre reescrita: rodar de novo não quebra nem duplica.
bash "$(dirname "$0")/chave-mysql.sh"
echo "deb [signed-by=/etc/apt/keyrings/mysql.gpg] http://repo.mysql.com/apt/ubuntu $(lsb_release -cs) mysql-8.4-lts" \
  > /etc/apt/sources.list.d/mysql.list
apt-get update -qq
if ! command -v mysqld >/dev/null 2>&1; then
  apt-get install -y --no-install-recommends mysql-server mysql-client
fi
install -m 0644 -o root -g root /tmp/mysql-peopleflow.cnf /etc/mysql/mysql.conf.d/zz-peopleflow.cnf
systemctl enable mysql
systemctl restart mysql
for _ in $(seq 1 30); do mysqladmin ping --silent 2>/dev/null && break; sleep 2; done
mysqladmin ping --silent || { echo "PARADO: o MySQL não respondeu em 60 s (journalctl -u mysql)." >&2; exit 1; }
mysql -N -e "SELECT VERSION(), @@time_zone, @@innodb_buffer_pool_size DIV 1048576, @@performance_schema"

echo "== 4/8 Node 24 LTS (NodeSource) =="
# A mesma linha do Node em que o pacote foi montado (24); o Ubuntu traz um Node antigo.
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
    > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq
  apt-get install -y --no-install-recommends nodejs
fi
node --version

echo "== 5/8 Usuário e pastas =="
# Usuário de sistema, sem shell e sem senha: quem invadir a aplicação não tem onde entrar.
id -u "$USUARIO" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$USUARIO"
install -d -m 0755 -o root -g root "$APP_DIR"
install -d -m 0750 -o "$USUARIO" -g "$USUARIO" "$APP_DIR/app"
# releases/ é do deploy: o scp entrega o pacote sem sudo e sem pôr o deploy no grupo da aplicação.
install -d -m 0750 -o deploy -g deploy "$APP_DIR/releases"
# Segredos que não são da aplicação (a chave da cópia e a conta de leitura do banco): só root.
install -d -m 0700 -o root -g root "$APP_DIR/segredos"
install -d -m 0700 -o root -g root "$BACKUPS"
for script in criar-banco.sh instalar.sh backup.sh restaurar.sh conferir-banco.sh medir-recursos.sh listar-backups.sh; do
  install -m 0755 -o root -g root "/tmp/$script" "$APP_DIR/$script"
done

echo "== 6/8 Unidade do systemd =="
cat > /etc/systemd/system/peopleflow.service <<UNIT
[Unit]
Description=PeopleFlow (homologação)
After=network-online.target mysql.service
Wants=network-online.target
Requires=mysql.service

[Service]
Type=simple
User=$USUARIO
Group=$USUARIO
WorkingDirectory=$APP_DIR/app
# O .env é lido pelo próprio Node (--env-file), que entende aspas e "<", ">" (o PF_SMTP_FROM tem os dois).
ExecStart=/usr/bin/node --env-file=$APP_DIR/.env --max-old-space-size=256 src/server/index.js
Restart=always
RestartSec=5
# 1 GB dividido com o MySQL. O que não pode cair é o banco: a aplicação volta sozinha, banco interrompido no meio de uma
# escrita, não.
MemoryHigh=380M
MemoryMax=480M
OOMPolicy=continue

NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadOnlyPaths=$APP_DIR/app
ProtectKernelTunables=true
ProtectControlGroups=true
RestrictSUIDSGID=true

StandardOutput=journal
StandardError=journal
SyslogIdentifier=peopleflow

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload

echo "== 7/8 Cópia de segurança diária =="
cat > /etc/cron.d/peopleflow-backup <<CRON
# Cópia do banco todo dia às 02:00 (Brasília), guardando as 14 mais novas.
MAILTO=""
0 2 * * * root $APP_DIR/backup.sh >> $BACKUPS/backup.log 2>&1
CRON
chmod 0644 /etc/cron.d/peopleflow-backup

echo "== 8/8 Conferência =="
"$APP_DIR/medir-recursos.sh" || true

echo
echo "Pronto. Falta, nesta ordem (docs/homologacao/publicacao-lustoza.md):"
echo "  1. enviar o .env ($APP_DIR/.env, dono $USUARIO, 600) e os segredos da cópia ($APP_DIR/segredos/, root, 600)"
echo "  2. sudo $APP_DIR/criar-banco.sh  — cria o banco pf_homolog e as contas pf_app e pf_backup com as senhas do .env"
echo "  3. enviar.ps1 (pacote) — o instalar.sh roda 'prisma migrate deploy' e sobe o serviço"
echo "  4. reduzir o sudo do deploy (sudoers-deploy, validado com visudo -c antes)"
