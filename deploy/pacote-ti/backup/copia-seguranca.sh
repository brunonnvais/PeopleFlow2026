#!/bin/bash
# 1.1-A11 — Cópia de segurança da homologação (roda na imagem do MySQL 8.4, que tem mysqldump e openssl).
#   agendar               todo dia às PF_BACKUP_HORA (padrão 02:00, horário de São Paulo); guarda PF_BACKUP_DIAS (padrão 14)
#   agora                 faz uma cópia já
#   testar-restauracao    restaura a cópia mais nova num banco TEMPORÁRIO e confere: a restauração termina sem erro e traz as
#                         mesmas tabelas do banco em uso (as linhas podem ser menos: o sistema continua em uso depois da cópia).
#                         Apaga o temporário. Nada de dado aparece: só nomes de tabelas e contagens.
# Cópia: mysqldump (consistente, sem travar) → gzip → AES-256 (openssl, chave do volume interno "segredos") em /copias, que é
# a pasta indicada pelo TI no .env. Uma cópia que falha NUNCA ganha o nome final nem apaga as antigas.
set -euo pipefail
export TZ=America/Sao_Paulo
DB=pf_homolog
TEMP_DB=pf_homolog_restauracao
DIR=/copias
KEY=/segredos/backup_key
CLIENT=(-h mysql -u pf_backup)
HOUR="${PF_BACKUP_HORA:-02:00}"
DAYS="${PF_BACKUP_DIAS:-14}"

if ! [[ "${HOUR}" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]]; then
  echo "PF_BACKUP_HORA inválida no .env (use HH:MM, ex.: 02:00). Corrija e rode: docker compose up -d"
  sleep 3600
  exit 1
fi

if ! [[ "${DAYS}" =~ ^[1-9][0-9]{0,2}$ ]]; then
  echo "PF_BACKUP_DIAS inválido no .env (use um número de dias, ex.: 14). Corrija e rode: docker compose up -d"
  sleep 3600
  exit 1
fi

load_password() { # a senha da conta da cópia, do volume interno (só quando vai falar com o banco)
  export MYSQL_PWD
  MYSQL_PWD="$(cat /segredos/backup_db_password)"
}

clock() { date +%s; }
pause() { sleep "$1"; }

# 1.1-backup-duplicado: o PF_BACKUP_HORA estritamente DEPOIS do instante dado (epoch). O dia seguinte sai de +86400 s sobre o
# instante, nunca de "+1 day" junto do horário (o date leria "+1" como fuso).
next_after() {
  local day candidate
  day=$(date -d "@$1" +%F)
  candidate=$(date -d "${day} ${HOUR}" +%s)
  if [ "${candidate}" -le "$1" ]; then
    day=$(date -d "@$(($1 + 86400))" +%F)
    candidate=$(date -d "${day} ${HOUR}" +%s)
  fi

  echo "${candidate}"
}

# Uma cópia por dia. O sleep pode acordar uns segundos ANTES da hora (o relógio do container é ajustado enquanto ele dorme):
# antes, o laço copiava às 01:59:5x, via 02:00 ainda no futuro e copiava de novo às 02:00:00 (duas cópias por noite desde
# 05/11). Agora, quem acorda cedo dorme o resto; e o próximo horário é calculado depois do que acabou de rodar.
schedule_loop() {
  local now next
  next=$(next_after "$(clock)")
  while true; do
    now=$(clock)
    if [ "${now}" -lt "${next}" ]; then
      pause $((next - now))
      continue
    fi

    copy_now || true # a falha já foi registrada; tenta de novo no dia seguinte
    now=$(clock)
    next=$(next_after "$((now > next ? now : next))")
  done
}

copy_now() {
  local name partial
  name="${DIR}/pf_homolog-$(date +%Y%m%d-%H%M%S).sql.gz.enc"
  partial="${name}.parcial"
  # pipefail: qualquer etapa que falhe (banco fora do ar, senha, disco) faz o "if" falhar — a parcial é apagada
  if ! mysqldump "${CLIENT[@]}" --single-transaction --no-tablespaces --routines --triggers --events --set-gtid-purged=OFF "${DB}" \
    | gzip -9 \
    | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:${KEY}" -out "${partial}"; then
    rm -f "${partial}"
    echo "$(date '+%d/%m/%Y %H:%M') FALHA na cópia de segurança (veja as linhas acima). As cópias anteriores foram mantidas."
    return 1
  fi

  # chamada pelo agendador ("copy_now || true"), o bash ignora o set -e aqui dentro: cada passo confere o próprio erro
  if ! mv "${partial}" "${name}"; then
    rm -f "${partial}"
    echo "$(date '+%d/%m/%Y %H:%M') FALHA ao gravar a cópia de segurança na pasta. As cópias anteriores foram mantidas."
    return 1
  fi

  find "${DIR}" -name 'pf_homolog-*.sql.gz.enc' -mtime "+${DAYS}" -delete
  find "${DIR}" -name 'pf_homolog-*.parcial' -mmin +60 -delete # sobra de uma cópia interrompida
  echo "$(date '+%d/%m/%Y %H:%M') cópia de segurança gravada: $(basename "${name}") ($(du -h "${name}" | cut -f1))"
}

tables_of() { # banco → nomes das tabelas, em ordem
  mysql "${CLIENT[@]}" -N -e "SELECT table_name FROM information_schema.tables WHERE table_schema='$1' AND table_type='BASE TABLE' ORDER BY table_name"
}

total_rows() { # banco → soma das linhas de todas as tabelas (contagem exata)
  local total=0 table
  for table in $(tables_of "$1"); do
    total=$((total + $(mysql "${CLIENT[@]}" -N -e "SELECT COUNT(*) FROM \`$1\`.\`${table}\`")))
  done
  echo "${total}"
}

restore_test() {
  local latest
  latest=$(ls -1t "${DIR}"/pf_homolog-*.sql.gz.enc 2>/dev/null | head -1 || true)
  if [ -z "${latest}" ]; then
    echo 'Nenhuma cópia de segurança na pasta. Faça uma antes: docker compose run --rm copia-agora'
    exit 1
  fi

  echo "Testando a restauração de $(basename "${latest}")…"
  mysql "${CLIENT[@]}" -e "DROP DATABASE IF EXISTS \`${TEMP_DB}\`; CREATE DATABASE \`${TEMP_DB}\`"
  # DEFINER sai: o banco temporário recebe os gatilhos com a conta da cópia (a conta do app não existe nele). Os gatilhos da
  # trilha (append-only) foram gravados com ";" no fim do corpo; o mysqldump o deixa dentro do comentário ("…'; */;;"), o que o
  # MySQL recusa ao restaurar — o ";" antes do " */;;" sai (o gatilho fica igual).
  if ! openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:${KEY}" -in "${latest}" | gunzip \
    | sed -E 's#/\*!50017 DEFINER=`[^`]+`@`[^`]+`\*/##g; s/DEFINER=`[^`]+`@`[^`]+`//g; s#; \*/;;$# */;;#' \
    | mysql "${CLIENT[@]}" "${TEMP_DB}"; then
    mysql "${CLIENT[@]}" -e "DROP DATABASE IF EXISTS \`${TEMP_DB}\`" || true
    echo 'RESTAURAÇÃO FALHOU: a cópia não pôde ser restaurada (veja as linhas acima). Avise a equipe do PeopleFlow.'
    exit 2
  fi

  local live restored rows live_rows
  live=$(tables_of "${DB}")
  restored=$(tables_of "${TEMP_DB}")
  rows=$(total_rows "${TEMP_DB}")
  live_rows=$(total_rows "${DB}")
  mysql "${CLIENT[@]}" -e "DROP DATABASE \`${TEMP_DB}\`"
  if [ "${live}" != "${restored}" ]; then
    echo 'RESTAURAÇÃO DIFERENTE: as tabelas da cópia não são as do banco em uso. Avise a equipe do PeopleFlow. Diferenças:'
    diff <(echo "${live}") <(echo "${restored}") || true
    exit 2
  fi

  echo "RESTAURAÇÃO OK: $(echo "${restored}" | wc -l) tabelas restauradas, ${rows} linhas (o banco em uso tem ${live_rows} agora)."
}

# Teste (tests/unit/backup-agendador.test.js): carrega só as funções, sem tocar no banco nem nos segredos.
if [ "${PF_BACKUP_SO_FUNCOES:-}" = sim ]; then
  return 0 2>/dev/null || exit 0
fi

load_password
case "${1:-agendar}" in
  agora) copy_now ;;
  testar-restauracao) restore_test ;;
  agendar)
    echo "Cópia de segurança diária às ${HOUR} (horário de São Paulo), guardando ${DAYS} dias, em ${DIR}."
    schedule_loop
    ;;
  *)
    echo 'Uso: agendar | agora | testar-restauracao'
    exit 1
    ;;
esac
