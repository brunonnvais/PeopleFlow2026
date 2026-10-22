#!/bin/bash
# 1.1-A11 — Cópia de segurança da homologação (roda na imagem do MySQL 8.4, que tem mysqldump e openssl).
#   agendar               todo dia às PF_BACKUP_HORA (padrão 02:00, horário de São Paulo); guarda PF_BACKUP_DIAS (padrão 14)
#   agora                 faz uma cópia já
#   testar-restauracao    restaura a cópia mais nova num banco TEMPORÁRIO, compara a quantidade de linhas de cada tabela
#                         com o banco em uso e apaga o temporário. Nada de dado aparece: só nomes de tabelas e contagens.
# Cópia: mysqldump (consistente, sem travar) → gzip → AES-256 (openssl, chave do volume interno "segredos") em /copias, que é
# a pasta indicada pelo TI no .env.
set -euo pipefail
export TZ=America/Sao_Paulo
export MYSQL_PWD
MYSQL_PWD="$(cat /segredos/backup_db_password)"
DB=pf_homolog
TEMP_DB=pf_homolog_restauracao
DIR=/copias
KEY=/segredos/backup_key
CLIENT=(-h mysql -u pf_backup)

copy_now() {
  local name="${DIR}/pf_homolog-$(date +%Y%m%d-%H%M%S).sql.gz.enc"
  mysqldump "${CLIENT[@]}" --single-transaction --no-tablespaces --routines --triggers --events --set-gtid-purged=OFF "${DB}" \
    | gzip -9 \
    | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:${KEY}" -out "${name}.parcial"
  mv "${name}.parcial" "${name}"
  find "${DIR}" -name 'pf_homolog-*.sql.gz.enc' -mtime "+${PF_BACKUP_DIAS:-14}" -delete
  echo "$(date '+%d/%m/%Y %H:%M') cópia de segurança gravada: $(basename "${name}") ($(du -h "${name}" | cut -f1))"
}

count_rows() { # banco → "tabela linhas" por linha, em ordem
  local tables
  tables=$(mysql "${CLIENT[@]}" -N -e "SELECT table_name FROM information_schema.tables WHERE table_schema='$1' AND table_type='BASE TABLE' ORDER BY table_name")
  for table in ${tables}; do
    echo "${table} $(mysql "${CLIENT[@]}" -N -e "SELECT COUNT(*) FROM \`$1\`.\`${table}\`")"
  done
}

restore_test() {
  local latest
  latest=$(ls -1t "${DIR}"/pf_homolog-*.sql.gz.enc 2>/dev/null | head -1 || true)
  if [ -z "${latest}" ]; then echo 'Nenhuma cópia de segurança na pasta. Rode antes: docker compose run --rm copia-agora'; exit 1; fi
  echo "Testando a restauração de $(basename "${latest}")…"
  mysql "${CLIENT[@]}" -e "DROP DATABASE IF EXISTS \`${TEMP_DB}\`; CREATE DATABASE \`${TEMP_DB}\`"
  # DEFINER sai: o banco temporário recebe os gatilhos com a conta da cópia (a conta do app não existe nele). Os gatilhos da
  # trilha (append-only) foram gravados com ";" no fim do corpo; o mysqldump o deixa dentro do comentário ("…'; */;;"), o que o
  # MySQL recusa ao restaurar — o ";" antes do " */;;" sai (o gatilho fica igual).
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:${KEY}" -in "${latest}" | gunzip \
    | sed -E 's#/\*!50017 DEFINER=`[^`]+`@`[^`]+`\*/##g; s/DEFINER=`[^`]+`@`[^`]+`//g; s#; \*/;;$# */;;#' \
    | mysql "${CLIENT[@]}" "${TEMP_DB}"
  local expected restored
  expected=$(count_rows "${DB}")
  restored=$(count_rows "${TEMP_DB}")
  mysql "${CLIENT[@]}" -e "DROP DATABASE \`${TEMP_DB}\`"
  if [ "${expected}" = "${restored}" ]; then
    echo "RESTAURAÇÃO OK: $(echo "${restored}" | wc -l) tabelas com a mesma quantidade de linhas do banco em uso."
  else
    echo 'RESTAURAÇÃO DIFERENTE do banco em uso (se houve uso do sistema depois da cópia, é esperado). Tabelas e linhas:'
    diff <(echo "${expected}") <(echo "${restored}") || true
    exit 2
  fi
}

case "${1:-agendar}" in
  agora) copy_now ;;
  testar-restauracao) restore_test ;;
  agendar)
    echo "Cópia de segurança diária às ${PF_BACKUP_HORA:-02:00} (horário de São Paulo), guardando ${PF_BACKUP_DIAS:-14} dias, em ${DIR}."
    while true; do
      now=$(date +%s)
      next=$(date -d "today ${PF_BACKUP_HORA:-02:00}" +%s)
      [ "${next}" -le "${now}" ] && next=$(date -d "tomorrow ${PF_BACKUP_HORA:-02:00}" +%s)
      sleep $((next - now))
      copy_now || echo "$(date '+%d/%m/%Y %H:%M') FALHA na cópia de segurança (veja as linhas acima)."
    done
    ;;
  *) echo 'Uso: agendar | agora | testar-restauracao'; exit 1 ;;
esac
