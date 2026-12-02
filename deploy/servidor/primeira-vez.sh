#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — os passos de root do CT101, com a senha do deploy (sudo com senha, digitada pelo Bruno no terminal).
# Junta, em ordem, os passos do docs/homologacao/publicacao-lustoza.md:
#   0. chave da Oracle (chave-mysql.sh): vencida ou diferente da fixada → PARA aqui, antes de tudo
#   A. preparar-servidor.sh (fuso, MySQL 8.4, Node 24, usuário peopleflow, pastas, systemd, cron das 02:00)
#   -  portão: B em diante só com o MySQL 8.4 instalado e respondendo
#   B. .env e segredos da cópia nos lugares certos (dono e modo), e as cópias de chegada apagadas
#   C. criar-banco.sh (pf_homolog VAZIO, pf_app@127.0.0.1 e pf_backup@localhost)
#   D. sudoers-deploy (validado com visudo -c antes): depois disso o enviar.ps1 instala sem senha
# PODE RODAR DE NOVO (02/12/2026: a 1ª rodada parou no MySQL pela chave vencida): cada passo vê o que já está feito e
# segue; nada é sobrescrito nem recriado. Estado ambíguo (ex.: .env no lugar E outro .env chegando) → PARA, sem mexer.
# Antes (do computador do Bruno, pelo próprio Claude):
#   scp deploy/servidor/{preparar-servidor.sh,chave-mysql.sh,primeira-vez.sh,sudoers-deploy,mysql-peopleflow.cnf,criar-banco.sh,instalar.sh,backup.sh,restaurar.sh,conferir-banco.sh,medir-recursos.sh,listar-backups.sh} peopleflow-srv:/tmp/
#   scp do .env e dos segredos para ~deploy/entrada/ (pasta 700)
# Rodar:  ssh -t peopleflow-srv 'sudo bash /tmp/primeira-vez.sh'
# Nenhum valor de senha ou chave aparece na tela.
# =============================================================================
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }

ENTRADA=/home/deploy/entrada
APP_DIR=/opt/peopleflow
AQUI=$(dirname "$0")
CHEGANDO=("$ENTRADA/peopleflow.env" "$ENTRADA/backup_key" "$ENTRADA/backup.cnf")
NO_LUGAR=("$APP_DIR/.env" "$APP_DIR/segredos/backup_key" "$APP_DIR/segredos/backup.cnf")

# ---- Conferência antes de mexer em qualquer coisa ----
for f in "$AQUI"/{preparar-servidor.sh,chave-mysql.sh,sudoers-deploy,mysql-peopleflow.cnf,criar-banco.sh}; do
  [[ -s "$f" ]] || { echo "PARADO: falta $f. Nada foi feito." >&2; exit 1; }
done
chegando=0; no_lugar=0
for f in "${CHEGANDO[@]}"; do [[ -s "$f" ]] && chegando=$((chegando + 1)); done
for f in "${NO_LUGAR[@]}"; do [[ -s "$f" ]] && no_lugar=$((no_lugar + 1)); done
if ! { (( chegando == 3 && no_lugar == 0 )) || (( chegando == 0 && no_lugar == 3 )); }; then
  echo "PARADO: segredos em estado misto (chegando: $chegando de 3 em $ENTRADA; no lugar: $no_lugar de 3 em $APP_DIR)." >&2
  echo "Nada foi feito. Chame o Claude/Bruno: não dá para saber qual .env vale sem olhar." >&2
  exit 1
fi

echo "######## 0. Chave da Oracle ########"
bash "$AQUI/chave-mysql.sh"

echo "######## A. Preparação ########"
bash "$AQUI/preparar-servidor.sh"

# ---- Portão: daqui em diante, só com o MySQL 8.4 no ar ----
mysqladmin ping --silent 2>/dev/null || { echo "PARADO: o MySQL não responde. B, C e D não rodaram." >&2; exit 1; }
versao=$(mysql -N -e 'SELECT VERSION()')
[[ "$versao" == 8.4.* ]] || { echo "PARADO: MySQL $versao (esperado 8.4.x). B, C e D não rodaram." >&2; exit 1; }
echo "MySQL $versao respondendo."

echo "######## B. Segredos ########"
if (( chegando == 3 )); then
  install -m 0600 -o peopleflow -g peopleflow "$ENTRADA/peopleflow.env" "$APP_DIR/.env"
  install -m 0600 -o root -g root "$ENTRADA/backup_key" "$APP_DIR/segredos/backup_key"
  install -m 0600 -o root -g root "$ENTRADA/backup.cnf" "$APP_DIR/segredos/backup.cnf"
  shred -u "${CHEGANDO[@]}"
else
  echo "Segredos já estavam no lugar (rodada anterior); nada mudou."
fi
ls -l "$APP_DIR/.env" "$APP_DIR/segredos/"

echo "######## C. Banco vazio ########"
conta() { mysql -N -e "SELECT COUNT(*) FROM mysql.user WHERE user='$1' AND host='$2'"; }
if mysql -N -e "SHOW DATABASES LIKE 'pf_homolog'" | grep -qx pf_homolog; then
  # 2ª rodada de 02/12/2026: a 1ª criou pf_app@'localhost', que não casa com a conexão TCP do app (skip-name-resolve). O
  # RENAME mantém senha e permissões; não recria nada.
  if [[ "$(conta pf_app localhost)" == 1 && "$(conta pf_app 127.0.0.1)" == 0 ]]; then
    mysql -e "RENAME USER 'pf_app'@'localhost' TO 'pf_app'@'127.0.0.1'"
    echo "Conta pf_app passou de 'localhost' para '127.0.0.1' (mesma senha e permissões)."
  fi
  [[ "$(conta pf_app 127.0.0.1)" == 1 && "$(conta pf_backup localhost)" == 1 ]] \
    || { echo "PARADO: pf_homolog existe mas faltam as contas pf_app@127.0.0.1 e/ou pf_backup@localhost. D não rodou." >&2; exit 1; }
  echo "pf_homolog e as contas pf_app e pf_backup já existiam (rodada anterior); nada mudou."
else
  "$APP_DIR/criar-banco.sh"
fi

echo "######## D. sudo do deploy (lista curta, sem senha) ########"
visudo -c -f "$AQUI/sudoers-deploy"
install -m 0440 -o root -g root "$AQUI/sudoers-deploy" /etc/sudoers.d/90-deploy-peopleflow
visudo -c

echo
echo "PRIMEIRA VEZ CONCLUÍDA. Próximo passo (sem senha): enviar.ps1 com o pacote."
