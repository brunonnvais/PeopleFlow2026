#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — a ÚNICA vez em que o CT101 precisa da senha do deploy (sudo com senha, digitada pelo Bruno no terminal).
# Junta, em ordem, os passos de root do docs/homologacao/publicacao-lustoza.md:
#   1. preparar-servidor.sh (MySQL 8.4, Node 24, usuário peopleflow, pastas, systemd, cron das 02:00)
#   2. .env e segredos da cópia nos lugares certos (dono e modo), e as cópias de chegada apagadas
#   3. criar-banco.sh (pf_homolog VAZIO, contas pf_app e pf_backup só em localhost)
#   4. sudoers-deploy (validado com visudo -c antes): depois disso o enviar.ps1 instala sem senha
# Antes (do computador do Bruno, pelo próprio Claude):
#   scp deploy/servidor/{preparar-servidor.sh,primeira-vez.sh,sudoers-deploy,mysql-peopleflow.cnf,criar-banco.sh,instalar.sh,backup.sh,restaurar.sh,conferir-banco.sh,medir-recursos.sh,listar-backups.sh} peopleflow-srv:/tmp/
#   scp do .env e dos segredos para ~deploy/entrada/ (pasta 700)
# Rodar:  ssh -t peopleflow-srv 'sudo bash /tmp/primeira-vez.sh'
# Nenhum valor de senha ou chave aparece na tela.
# =============================================================================
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }

ENTRADA=/home/deploy/entrada
APP_DIR=/opt/peopleflow
for f in "$ENTRADA/peopleflow.env" "$ENTRADA/backup_key" "$ENTRADA/backup.cnf" /tmp/sudoers-deploy; do
  [[ -s "$f" ]] || { echo "Falta $f. Nada foi feito." >&2; exit 1; }
done
[[ ! -e "$APP_DIR/.env" ]] || { echo "$APP_DIR/.env já existe: este script é só para a primeira vez. Nada foi feito." >&2; exit 1; }

echo "######## A. Preparação ########"
bash /tmp/preparar-servidor.sh

echo "######## B. Segredos ########"
install -m 0600 -o peopleflow -g peopleflow "$ENTRADA/peopleflow.env" "$APP_DIR/.env"
install -m 0600 -o root -g root "$ENTRADA/backup_key" "$APP_DIR/segredos/backup_key"
install -m 0600 -o root -g root "$ENTRADA/backup.cnf" "$APP_DIR/segredos/backup.cnf"
shred -u "$ENTRADA/peopleflow.env" "$ENTRADA/backup_key" "$ENTRADA/backup.cnf"
ls -l "$APP_DIR/.env" "$APP_DIR/segredos/"

echo "######## C. Banco vazio ########"
"$APP_DIR/criar-banco.sh"

echo "######## D. sudo do deploy (lista curta, sem senha) ########"
visudo -c -f /tmp/sudoers-deploy
install -m 0440 -o root -g root /tmp/sudoers-deploy /etc/sudoers.d/90-deploy-peopleflow
visudo -c

echo
echo "PRIMEIRA VEZ CONCLUÍDA. Próximo passo (sem senha): enviar.ps1 com o pacote."
