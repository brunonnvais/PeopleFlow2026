#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — cópia de segurança do banco no CT101 (cron às 02:00, como root; também à mão com sudo)
#
#   sudo /opt/peopleflow/backup.sh [banco] [rótulo]
#     sudo /opt/peopleflow/backup.sh antes-1.2.10                       (banco pf_homolog, o padrão)
#     sudo /opt/peopleflow/backup.sh pf_homolog_pilotos antes-1.3.1     (ambiente dos pilotos, NSI-237)
#   O banco só pode ser um dos conhecidos (pf_homolog, pf_homolog_pilotos). O rótulo não aceita "_", então nunca se confunde
#   com o nome do banco. Cada banco tem o seu prefixo (pf_homolog-…, pf_homolog_pilotos-…) e a sua rotação: a cópia de um
#   nunca apaga a do outro.
#
# MESMO FORMATO da 8443 (deploy/pacote-ti/backup/copia-seguranca.sh): mysqldump consistente (sem travar) → gzip → AES-256
# (chave em /opt/peopleflow/segredos/backup_key, a mesma da 8443, para as cópias de lá restaurarem aqui) e, ao lado, o
# .hmac (HMAC-SHA256 do arquivo cifrado, com chave derivada da chave da cópia). A restauração confere o HMAC antes de decifrar.
# Rotação: guarda as GUARDAR cópias mais novas (por quantidade, não por idade: uma semana sem cópia não apaga as antigas).
# Uma cópia que falha nunca ganha o nome final nem apaga as anteriores.
# Depois de cada cópia, o Bruno baixa para C:\Users\bsnovais\peopleflow-backups\servidor\ com o baixar-backups.ps1 (sha256).
# =============================================================================
set -euo pipefail
export TZ=America/Sao_Paulo
cd /

DIR=/var/backups/peopleflow
KEY=/opt/peopleflow/segredos/backup_key
CNF=/opt/peopleflow/segredos/backup.cnf
GUARDAR=14

# Argumentos conferidos antes de tudo (antes até do "Rode com sudo", para o teste conferir sem root).
DB=pf_homolog
if [[ "${1:-}" == *_* ]]; then DB="$1"; shift; fi
case "$DB" in
  pf_homolog | pf_homolog_pilotos) ;;
  *) echo "Banco desconhecido: use pf_homolog ou pf_homolog_pilotos." >&2; exit 1 ;;
esac
[[ $# -le 1 ]] || { echo "Uso: backup.sh [banco] [rótulo]" >&2; exit 1; }
ROTULO="${1:-}"
[[ -z "$ROTULO" || "$ROTULO" =~ ^[a-z0-9.-]{1,40}$ ]] || { echo "Rótulo: letras minúsculas, números, ponto e hífen." >&2; exit 1; }
# Os avisos da última cópia do pf_homolog continuam com o nome de sempre; os dos pilotos levam o nome do banco.
SUFIXO=""
[[ "$DB" == pf_homolog ]] || SUFIXO="-$DB"

[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }
[[ -s "$KEY" && -s "$CNF" ]] || { echo "Falta a chave da cópia ou o backup.cnf em /opt/peopleflow/segredos/." >&2; exit 1; }

mac_key() { printf 'peopleflow-backup-hmac|' | cat - "$KEY" | sha256sum | cut -d' ' -f1; }
file_mac() { openssl dgst -sha256 -mac HMAC -macopt "hexkey:$(mac_key)" -r "$1" | cut -d' ' -f1; }

mkdir -p "$DIR"
NOME="$DIR/$DB-$(date +%Y%m%d-%H%M%S)${ROTULO:+-$ROTULO}.sql.gz.enc"
PARCIAL="$NOME.parcial"
if ! mysqldump --defaults-extra-file="$CNF" --single-transaction --no-tablespaces --routines --triggers --events \
  --set-gtid-purged=OFF "$DB" | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$KEY" -out "$PARCIAL"; then
  rm -f "$PARCIAL"
  printf '%s FALHOU (mysqldump, compactação ou cifra). Nada foi apagado.\n' "$(date '+%d/%m/%Y %H:%M')" | tee "$DIR/ULTIMA-COPIA-FALHOU$SUFIXO.txt" >&2
  exit 1
fi

MAC=$(file_mac "$PARCIAL")
[[ -n "$MAC" ]] || { rm -f "$PARCIAL"; echo "FALHOU ao calcular o HMAC. Nada foi apagado." >&2; exit 1; }
printf '%s\n' "$MAC" > "$PARCIAL.hmac"
mv "$PARCIAL" "$NOME"
mv "$PARCIAL.hmac" "$NOME.hmac"
chmod 600 "$NOME" "$NOME.hmac"

# Só as GUARDAR mais novas DESTE banco; as com rótulo (antes de uma publicação) entram na mesma conta. O "-2" depois do
# nome (a data começa pelo ano, 2…) separa pf_homolog-… de pf_homolog_pilotos-….
ls -1t "$DIR/$DB"-2*.sql.gz.enc | tail -n +$((GUARDAR + 1)) | while read -r velha; do rm -f "$velha" "$velha.hmac"; done
find "$DIR" -name '*.parcial*' -mmin +60 -delete

printf '%s %s\n' "$(date '+%d/%m/%Y %H:%M')" "$(basename "$NOME")" > "$DIR/ULTIMA-COPIA-OK$SUFIXO.txt"
rm -f "$DIR/ULTIMA-COPIA-FALHOU$SUFIXO.txt"
echo "$(date '+%d/%m/%Y %H:%M') cópia gravada: $(basename "$NOME") ($(stat -c %s "$NOME") bytes, sha256 $(sha256sum "$NOME" | cut -c1-64))"
