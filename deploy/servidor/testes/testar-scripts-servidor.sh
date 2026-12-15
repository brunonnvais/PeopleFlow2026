#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — teste dos scripts do CT101 (backup.sh, instalar.sh, listar-backups.sh, sudoers-deploy e
# pilotos-primeira-vez.sh) num container DESCARTÁVEL, como root. Nunca no CT101: o script recusa fora de um container.
# Os scripts reais rodam de verdade (bash, openssl, gzip, tar, sudo, visudo, useradd, node); só o que depende do servidor
# é dublê: MySQL (mysql, mysqldump, mysqladmin), systemctl, journalctl, ufw e curl. Tudo fictício.
#
# Rodar (na raiz do repositório):
#   MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD:/repo:ro" node:24-bookworm-slim bash /repo/deploy/servidor/testes/testar-scripts-servidor.sh
# Sai com 0 só se todas as conferências passarem.
# =============================================================================
set -uo pipefail
[[ -f /.dockerenv && $EUID -eq 0 ]] || { echo "Só dentro do container de teste, como root." >&2; exit 2; }
S=/repo/deploy/servidor
FALHAS=0
CONTADOR=0
confere() {
  local descricao=$1; shift
  CONTADOR=$((CONTADOR + 1))
  if "$@" >/dev/null 2>&1; then echo "ok $CONTADOR - $descricao"; else echo "FALHOU $CONTADOR - $descricao"; FALHAS=$((FALHAS + 1)); fi
}
nao() { ! "$@"; }
conta() { local n; n=$(ls -1 $1 2>/dev/null | wc -l); [[ "$n" == "$2" ]]; }

echo "# preparando o container"
apt-get update -qq >/dev/null 2>&1 && apt-get install -y -qq --no-install-recommends openssl sudo >/dev/null 2>&1 \
  || { echo "Não consegui instalar openssl e sudo no container." >&2; exit 2; }

# ---- Dublês (em /usr/local/bin, antes de /usr/bin no PATH e no secure_path do sudo) ----
B=/usr/local/bin
cat > $B/mysqldump <<'EOF'
#!/usr/bin/env bash
echo "-- dump fictício de ${@: -1}"
EOF
cat > $B/mysqladmin <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > $B/mysql <<'EOF'
#!/usr/bin/env bash
# Dublê do MySQL: VERSION e SHOW GRANTS respondem; o resto (SQL pela entrada padrão) vai para /tmp/mysql-entrada.sql.
case "$*" in
  *"SELECT VERSION()"*) echo 8.4.7 ;;
  *"SHOW GRANTS FOR 'pf_app_pilotos'"*) echo "GRANT USAGE ON *.* TO \`pf_app_pilotos\`@\`127.0.0.1\`"
                                        echo "GRANT ALL PRIVILEGES ON \`pf_homolog_pilotos\`.* TO \`pf_app_pilotos\`@\`127.0.0.1\`"
                                        [[ -e /tmp/grant-errado ]] && echo "GRANT SELECT ON \`pf_homolog\`.* TO \`pf_app_pilotos\`@\`127.0.0.1\`" ;;
  *) cat >> /tmp/mysql-entrada.sql ;;
esac
EOF
cat > $B/systemctl <<'EOF'
#!/usr/bin/env bash
echo "$*" >> /tmp/systemctl.log
case "$1 ${2:-}" in
  "start peopleflow") echo 5090 >> /tmp/portas-no-ar ;;
  "start peopleflow-pilotos") echo 5091 >> /tmp/portas-no-ar ;;
esac
exit 0
EOF
cat > $B/journalctl <<'EOF'
#!/usr/bin/env bash
echo "log fictício"
EOF
cat > $B/curl <<'EOF'
#!/usr/bin/env bash
porta=$(sed -E 's#.*:([0-9]+)/.*#\1#' <<< "${@: -1}")
grep -qx "$porta" /tmp/portas-no-ar 2>/dev/null
EOF
cat > $B/ufw <<'EOF'
#!/usr/bin/env bash
case "$*" in
  status) printf 'Status: active\n\nTo Action From\n22/tcp ALLOW Anywhere\n5090/tcp ALLOW 10.0.0.9\n' ;;
  "show added") printf "Added user rules (see 'ufw status' for running firewall):\nufw allow 22/tcp\nufw allow from 10.0.0.9 to any port 5090 proto tcp comment 'proxy do firewall'\n" ;;
  *) echo "$*" >> /tmp/ufw.log ;;
esac
EOF
chmod 755 $B/mysqldump $B/mysqladmin $B/mysql $B/systemctl $B/journalctl $B/curl $B/ufw
# O sudoers cita /usr/bin/systemctl e /usr/bin/journalctl (caminho do Ubuntu); no container eles não existem.
ln -s $B/systemctl /usr/bin/systemctl; ln -s $B/journalctl /usr/bin/journalctl
: > /tmp/portas-no-ar; touch /tmp/migrou.log; chmod 666 /tmp/migrou.log

# ---- Um CT101 fictício: homologação no ar, com .env, chave da cópia e um pacote ----
useradd --create-home --shell /bin/bash deploy
useradd --system --home /opt/peopleflow --shell /usr/sbin/nologin peopleflow
install -d -m 0755 /opt/peopleflow
install -d -m 0750 -o peopleflow -g peopleflow /opt/peopleflow/app
install -d -m 0750 -o deploy -g deploy /opt/peopleflow/releases
install -d -m 0700 /opt/peopleflow/segredos /var/backups/peopleflow
for f in backup.sh instalar.sh conferir-banco.sh listar-backups.sh medir-recursos.sh restaurar.sh; do
  install -m 0755 "$S/$f" /opt/peopleflow/$f
done
head -c 48 /dev/urandom | base64 > /opt/peopleflow/segredos/backup_key
printf '[client]\nuser=pf_backup\npassword=senha-ficticia\n' > /opt/peopleflow/segredos/backup.cnf
cat > /opt/peopleflow/.env <<'EOF'
PF_ENV=homologacao
PF_HTTP_PORT=5090
PF_PUBLIC_ORIGIN=https://exemplo.invalid
PF_TRUST_PROXY=10.0.0.9
PF_DB_NAME=pf_homolog
PF_DB_PASSWORD=senhaficticiadahomologacao
PF_COST_KEY=chave-ficticia-do-custo-com-mais-de-32-caracteres
PF_VERTICE_URL=https://vertice.exemplo.invalid
PF_VERTICE_CHAVE=chave-ficticia
PF_SMTP_HOST=smtp.exemplo.invalid
PF_SMTP_PORT=587
PF_SMTP_SECURITY=starttls
PF_SMTP_USER=remetente@exemplo.invalid
PF_SMTP_PASSWORD=senha-smtp-ficticia
PF_SMTP_FROM="PeopleFlow <remetente@exemplo.invalid>"
PF_VERSION=checkpoint/0.0.0-anterior
EOF
chown peopleflow:peopleflow /opt/peopleflow/.env; chmod 600 /opt/peopleflow/.env
echo "marca da homologação" > /opt/peopleflow/app/MARCA
printf 'versao=checkpoint/0.0.0-anterior\ncommit=abc1234\n' > /opt/peopleflow/VERSAO

PKG=/tmp/pacote; mkdir -p $PKG/src/server $PKG/prisma/migrations $PKG/scripts
echo "// fictício" > $PKG/src/server/index.js
printf 'versao=checkpoint/9.9.9-teste\ncommit=abc1234\n' > $PKG/VERSAO
echo "process.getBuiltinModule('node:fs').appendFileSync('/tmp/migrou.log', process.env.PF_DB_NAME + '\n');" > $PKG/scripts/db-migrate.js
NOME_PACOTE=peopleflow-20991231-000000-abc1234.tar.gz
tar -czf /opt/peopleflow/releases/$NOME_PACOTE -C $PKG .
( cd /opt/peopleflow/releases && sha256sum $NOME_PACOTE > $NOME_PACOTE.sha256 )
chown deploy:deploy /opt/peopleflow/releases/*

echo "# 1. backup.sh: argumentos"
confere "banco desconhecido é recusado" nao /opt/peopleflow/backup.sh pf_outro
confere "rótulo com _ vira banco e é recusado" nao /opt/peopleflow/backup.sh antes_1
confere "argumentos demais são recusados" nao /opt/peopleflow/backup.sh pf_homolog_pilotos a b
confere "sem root: recusado (depois de aceitar os argumentos)" bash -c "sudo -u deploy /opt/peopleflow/backup.sh pf_homolog_pilotos x 2>&1 | grep -q 'Rode com sudo'"

echo "# 2. backup.sh: um banco não apaga a cópia do outro"
D=/var/backups/peopleflow
for i in $(seq -w 1 15); do
  touch -d "2026-12-01 00:$i" "$D/pf_homolog-202612010000$i.sql.gz.enc" "$D/pf_homolog_pilotos-202612010000$i.sql.gz.enc"
done
confere "cópia dos pilotos gravada" /opt/peopleflow/backup.sh pf_homolog_pilotos teste-pilotos
confere "pilotos: ficam as 14 mais novas" conta "$D/pf_homolog_pilotos-2*.sql.gz.enc" 14
confere "pf_homolog: as 15 intactas" conta "$D/pf_homolog-2*.sql.gz.enc" 15
confere "a cópia nova dos pilotos tem rótulo e .hmac" bash -c "ls $D/pf_homolog_pilotos-*-teste-pilotos.sql.gz.enc.hmac"
confere "aviso de última cópia dos pilotos com o nome do banco" test -s $D/ULTIMA-COPIA-OK-pf_homolog_pilotos.txt
confere "aviso da homologação não foi escrito pelos pilotos" test ! -e $D/ULTIMA-COPIA-OK.txt
confere "a cópia dos pilotos decifra e é do banco dos pilotos" bash -c "openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass file:/opt/peopleflow/segredos/backup_key -in $D/pf_homolog_pilotos-*-teste-pilotos.sql.gz.enc | gunzip | grep -qx -- '-- dump fictício de pf_homolog_pilotos'"
confere "cópia da homologação sem banco no argumento (como antes)" /opt/peopleflow/backup.sh antes-teste
confere "pf_homolog: ficam as 14 mais novas" conta "$D/pf_homolog-2*.sql.gz.enc" 14
confere "pilotos: continuam 14" conta "$D/pf_homolog_pilotos-2*.sql.gz.enc" 14
confere "a cópia da homologação é do pf_homolog" bash -c "openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass file:/opt/peopleflow/segredos/backup_key -in $D/pf_homolog-*-antes-teste.sql.gz.enc | gunzip | grep -qx -- '-- dump fictício de pf_homolog'"

echo "# 3. listar-backups.sh"
LISTA=$(/opt/peopleflow/listar-backups.sh)
confere "lista as cópias dos dois bancos" bash -c "[[ \$(grep -c ' pf_homolog_pilotos-' <<< \"$LISTA\") -ge 2 && \$(grep -c ' pf_homolog-2' <<< \"$LISTA\") -ge 2 ]]"
PILOTO=$(ls -1t $D/pf_homolog_pilotos-*-teste-pilotos.sql.gz.enc | head -1 | xargs basename)
confere "copia uma cópia dos pilotos para o deploy" bash -c "/opt/peopleflow/listar-backups.sh copiar $PILOTO && [[ \$(stat -c %U /tmp/peopleflow-copia/$PILOTO) == deploy ]]"
confere "nome fora do padrão é recusado" nao /opt/peopleflow/listar-backups.sh copiar ../segredos/backup_key
confere "banco desconhecido é recusado" nao /opt/peopleflow/listar-backups.sh copiar pf_outro-20261201.sql.gz.enc
/opt/peopleflow/listar-backups.sh limpar
mkdir -p /tmp/so-homolog && mv $D/pf_homolog_pilotos-* /tmp/so-homolog/
confere "listar sem nenhuma cópia dos pilotos ainda sai com 0" /opt/peopleflow/listar-backups.sh
mv /tmp/so-homolog/* $D/

echo "# 4. instalar.sh: conferências antes de mexer"
confere "banco desconhecido é recusado" nao /opt/peopleflow/instalar.sh /opt/peopleflow/releases/$NOME_PACOTE pf_outro
confere "pilotos sem .env: recusado" nao /opt/peopleflow/instalar.sh /opt/peopleflow/releases/$NOME_PACOTE pf_homolog_pilotos
mkdir -p /opt/peopleflow-pilotos && printf 'PF_DB_NAME=pf_homolog\nPF_HTTP_PORT=5091\n' > /opt/peopleflow-pilotos/.env
confere ".env dos pilotos apontando para o pf_homolog: recusado" bash -c "/opt/peopleflow/instalar.sh /opt/peopleflow/releases/$NOME_PACOTE pf_homolog_pilotos 2>&1 | grep -q 'não aponta para o banco pf_homolog_pilotos'"
confere "e nada foi aberto" test ! -e /opt/peopleflow-pilotos/app.novo
rm -rf /opt/peopleflow-pilotos
confere "pacote fora de releases/: recusado" bash -c "cp /opt/peopleflow/releases/$NOME_PACOTE /tmp/ && ! /opt/peopleflow/instalar.sh /tmp/$NOME_PACOTE"

echo "# 5. pilotos-primeira-vez.sh (os passos de root)"
mkdir -p /tmp/pilotos
for f in pilotos-primeira-vez.sh peopleflow-pilotos.service sudoers-deploy backup.sh instalar.sh conferir-banco.sh listar-backups.sh medir-recursos.sh; do
  cp "$S/$f" /tmp/pilotos/
done
for v in 1 2 3; do touch -d "2026-12-0$v" /opt/peopleflow/releases/peopleflow-2026120$v-000000-velho0$v.tar.gz; done
ENV_HOMOLOG_ANTES=$(sha256sum /opt/peopleflow/.env)
: > /tmp/systemctl.log
SAIDA=$(bash /tmp/pilotos/pilotos-primeira-vez.sh 2>&1); CODIGO=$?
echo "$SAIDA" > /tmp/saida-pilotos.txt
confere "rodou até o fim (código 0)" test "$CODIGO" -eq 0
E=/opt/peopleflow-pilotos/.env
valor() { sed -n "s/^$1=//p" "$E" | tail -1; }
confere ".env dos pilotos: dono peopleflow-pilotos, modo 600" bash -c "[[ \$(stat -c '%U %a' $E) == 'peopleflow-pilotos 600' ]]"
confere ".env: banco, porta, ambiente e endereço dos pilotos" bash -c "grep -qx PF_DB_NAME=pf_homolog_pilotos $E && grep -qx PF_HTTP_PORT=5091 $E && grep -qx PF_ENV=homologacao $E && grep -qx PF_PUBLIC_ORIGIN=https://peopleflow-teste.serbom.com.br $E"
confere ".env: conta própria e centros de custo fictícios" bash -c "grep -qx PF_DB_USER=pf_app_pilotos $E && grep -qx PF_CC_SOURCE=simulador $E"
confere ".env: nenhuma chave de dado real" bash -c "! grep -E '^(PF_COST_KEY|PF_SCRAMBLE_KEY|PF_VERTICE_[A-Z]+|PF_P2P_[A-Z]+|PF_EMBARALHAR_DADO_REAL|PF_MASCARAR_SALARIO)=' $E"
confere ".env: SMTP e proxy copiados da homologação como estão (aspas incluídas)" bash -c "grep -qx 'PF_SMTP_FROM=\"PeopleFlow <remetente@exemplo.invalid>\"' $E && grep -qx PF_SMTP_PASSWORD=senha-smtp-ficticia $E && grep -qx PF_TRUST_PROXY=10.0.0.9 $E"
SENHA=$(valor PF_DB_PASSWORD); JWT=$(valor PF_JWT_SECRET)
confere ".env: senhas novas e longas" bash -c "[[ ${#SENHA} -ge 40 && ${#JWT} -ge 60 && '$SENHA' != senhaficticiadahomologacao ]]"
confere "nenhuma senha aparece na tela" bash -c "! grep -qF -e '$SENHA' -e '$JWT' -e senha-smtp-ficticia /tmp/saida-pilotos.txt"
confere "banco e conta: só no pf_homolog_pilotos" bash -c "grep -q 'CREATE DATABASE IF NOT EXISTS \`pf_homolog_pilotos\`' /tmp/mysql-entrada.sql && grep -q \"GRANT ALL PRIVILEGES ON \\\`pf_homolog_pilotos\\\`.\* TO 'pf_app_pilotos'@'127.0.0.1'\" /tmp/mysql-entrada.sql && ! grep -q '\`pf_homolog\`' /tmp/mysql-entrada.sql"
confere "a conta da cópia lê o banco dos pilotos" grep -q "ON \`pf_homolog_pilotos\`.\* TO 'pf_backup'@'localhost'" /tmp/mysql-entrada.sql
confere "unidade instalada" cmp "$S/peopleflow-pilotos.service" /etc/systemd/system/peopleflow-pilotos.service
confere "serviço dos pilotos habilitado e iniciado" bash -c "grep -qx 'enable peopleflow-pilotos' /tmp/systemctl.log && grep -qx 'start peopleflow-pilotos' /tmp/systemctl.log"
confere "serviço da homologação não foi parado nem reiniciado" bash -c "! grep -E '^(stop|start|restart) peopleflow$' /tmp/systemctl.log"
confere "cópia diária dos pilotos às 02:30" grep -q '^30 2 \* \* \* root /opt/peopleflow/backup.sh pf_homolog_pilotos ' /etc/cron.d/peopleflow-pilotos-backup
confere "firewall: a regra da 5090 repetida para a 5091, só ela" bash -c "[[ \$(cat /tmp/ufw.log) == 'allow from 10.0.0.9 to any port 5091 proto tcp comment PeopleFlow pilotos (NSI-237)' ]]"
confere "sudoers instalado (440) e válido" bash -c "[[ \$(stat -c %a /etc/sudoers.d/90-deploy-peopleflow) == 440 ]] && visudo -c -q"
confere "aplicação dos pilotos instalada e migrada no banco dos pilotos" bash -c "test -f /opt/peopleflow-pilotos/app/src/server/index.js && grep -qx pf_homolog_pilotos /tmp/migrou.log && ! grep -qx pf_homolog /tmp/migrou.log"
confere "versão dos pilotos registrada" bash -c "grep -qx versao=checkpoint/9.9.9-teste /opt/peopleflow-pilotos/VERSAO && grep -qx PF_VERSION=checkpoint/9.9.9-teste $E"
confere "homologação intacta: app, VERSAO e .env" bash -c "test -f /opt/peopleflow/app/MARCA && grep -qx versao=checkpoint/0.0.0-anterior /opt/peopleflow/VERSAO && [[ \"\$(sha256sum /opt/peopleflow/.env)\" == '$ENV_HOMOLOG_ANTES' ]]"
confere "instalar nos pilotos não apaga pacote (4 em releases/)" conta "/opt/peopleflow/releases/peopleflow-*.tar.gz" 4
confere "scripts novos no lugar (root, 755)" bash -c "cmp $S/backup.sh /opt/peopleflow/backup.sh && [[ \$(stat -c '%U %a' /opt/peopleflow/instalar.sh) == 'root 755' ]]"

echo "# 6. pilotos-primeira-vez.sh de novo (pode rodar de novo)"
ENV_PILOTOS_ANTES=$(sha256sum $E)
bash /tmp/pilotos/pilotos-primeira-vez.sh > /tmp/saida-pilotos-2.txt 2>&1; CODIGO2=$?
confere "segunda rodada termina com 0" test "$CODIGO2" -eq 0
confere "o .env dos pilotos não mudou" bash -c "[[ \"\$(sha256sum $E)\" == '$ENV_PILOTOS_ANTES' ]]"
confere "e a 2ª rodada diz que ele já existia" grep -q "já existia" /tmp/saida-pilotos-2.txt
printf 'PF_VERTICE_URL=https://vertice.exemplo.invalid\n' >> $E
confere ".env dos pilotos com chave de dado real: PARA" bash -c "bash /tmp/pilotos/pilotos-primeira-vez.sh 2>&1 | grep -q 'PARADO: o .env dos pilotos tem PF_VERTICE_URL'"
sed -i '/^PF_VERTICE_URL=/d' $E
touch /tmp/grant-errado
confere "conta dos pilotos com permissão no pf_homolog: PARA" bash -c "bash /tmp/pilotos/pilotos-primeira-vez.sh 2>&1 | grep -q 'PARADO: a conta pf_app_pilotos tem permissão no pf_homolog'"
rm -f /tmp/grant-errado

echo "# 7. sudo do deploy (lista curta)"
pode() { sudo -u deploy sudo -n -l "$@" >/dev/null 2>&1; }
confere "deploy lê o log da homologação (200 linhas)" pode /usr/bin/journalctl -u peopleflow -n 200 --no-pager
confere "deploy lê o log dos pilotos (hoje)" pode /usr/bin/journalctl -u peopleflow-pilotos --since today --no-pager
confere "deploy NÃO lê o log de outro serviço" nao pode /usr/bin/journalctl -u ssh -n 200 --no-pager
confere "deploy NÃO abre o journalctl com paginador" nao pode /usr/bin/journalctl -u peopleflow -n 200
confere "deploy reinicia os pilotos" pode /usr/bin/systemctl restart peopleflow-pilotos
confere "deploy confere o banco dos pilotos" pode /opt/peopleflow/conferir-banco.sh pf_homolog_pilotos
confere "deploy NÃO confere outro banco" nao pode /opt/peopleflow/conferir-banco.sh mysql
confere "deploy instala nos pilotos" pode /opt/peopleflow/instalar.sh /opt/peopleflow/releases/$NOME_PACOTE pf_homolog_pilotos
confere "deploy faz a cópia dos pilotos" pode /opt/peopleflow/backup.sh pf_homolog_pilotos antes-x
confere "deploy lê a versão dos pilotos" pode /usr/bin/cat /opt/peopleflow-pilotos/VERSAO
confere "deploy NÃO lê o .env dos pilotos" nao pode /usr/bin/cat /opt/peopleflow-pilotos/.env

echo "# 8. instalar.sh na homologação, sem o banco no argumento (como o enviar.ps1 antigo)"
: > /tmp/systemctl.log
confere "instala na homologação" /opt/peopleflow/instalar.sh /opt/peopleflow/releases/$NOME_PACOTE
confere "migrou o pf_homolog" grep -qx pf_homolog /tmp/migrou.log
confere "não tocou no serviço dos pilotos" bash -c "! grep -q peopleflow-pilotos /tmp/systemctl.log"
confere "app anterior guardada" test -f /opt/peopleflow/app.anterior/MARCA
confere "a homologação mantém a rotação (3 pacotes)" conta "/opt/peopleflow/releases/peopleflow-*.tar.gz" 3

echo
if (( FALHAS == 0 )); then echo "TUDO CERTO: $CONTADOR conferências."; exit 0; fi
echo "FALHARAM $FALHAS de $CONTADOR conferências." >&2
echo "--- saída do pilotos-primeira-vez.sh ---" >&2; cat /tmp/saida-pilotos.txt >&2
exit 1
