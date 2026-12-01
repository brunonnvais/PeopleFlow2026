#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — restauração de uma cópia de segurança (8443 ou CT101: o formato é o mesmo). Com sudo.
#
#   sudo /opt/peopleflow/restaurar.sh testar <cópia.sql.gz.enc>
#       Restaura num banco TEMPORÁRIO (pf_homolog_restauracao), mostra as contagens e o sha256 por tabela
#       (conferir-banco.sh) e apaga o temporário. Não toca no pf_homolog. Pode rodar com o sistema no ar.
#
#   sudo /opt/peopleflow/restaurar.sh carregar <cópia.sql.gz.enc> --confirmo
#       Carrega a cópia NO pf_homolog. Só com o serviço parado e o banco VAZIO (a mudança da 8443 para cá) — recusa se o
#       pf_homolog já tiver tabelas. Restaurar por cima de um banco em uso é outra decisão, só com ordem do Bruno, e é
#       feita apagando e recriando o banco à mão (docs/homologacao/publicacao-lustoza.md, "Voltar").
#
# Nada é decifrado sem o HMAC conferido (cópia alterada, corrompida ou sem .hmac é recusada). Os DEFINER do dump saem
# (as contas da 8443 não existem aqui): os gatilhos são recriados com a conta que restaura. O ";" que o mysqldump deixa
# dentro do comentário do corpo dos gatilhos da trilha sai (o MySQL recusaria ao restaurar) — igual ao teste da 8443.
# Nada de dado aparece: só nomes de tabelas, contagens e resumos sha256.
# =============================================================================
set -euo pipefail
cd /

MODO="${1:-}"
COPIA="${2:-}"
KEY=/opt/peopleflow/segredos/backup_key
DB=pf_homolog
TEMP=pf_homolog_restauracao

[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }
[[ "$MODO" == testar || "$MODO" == carregar ]] || { echo "Uso: restaurar.sh testar|carregar <cópia> [--confirmo]" >&2; exit 1; }
[[ -s "$COPIA" ]] || { echo "Cópia não encontrada: $COPIA" >&2; exit 1; }
[[ -s "$KEY" ]] || { echo "Falta a chave da cópia em $KEY." >&2; exit 1; }

mac_key() { printf 'peopleflow-backup-hmac|' | cat - "$KEY" | sha256sum | cut -d' ' -f1; }
ESPERADO=$(tr -d '[:space:]' < "$COPIA.hmac" 2>/dev/null || true)
ATUAL=$(openssl dgst -sha256 -mac HMAC -macopt "hexkey:$(mac_key)" -r "$COPIA" | cut -d' ' -f1)
[[ -n "$ESPERADO" && "$ESPERADO" == "$ATUAL" ]] || { echo "CÓPIA RECUSADA: HMAC ausente ou não confere. Nada foi decifrado." >&2; exit 2; }
echo "HMAC conferido: $(basename "$COPIA") (sha256 do arquivo $(sha256sum "$COPIA" | cut -c1-64))"

carregar_em() { # banco de destino
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$KEY" -in "$COPIA" | gunzip \
    | sed -E 's#/\*!50017 DEFINER=`[^`]+`@`[^`]+`\*/##g; s/DEFINER=`[^`]+`@`[^`]+`//g; s#; \*/;;$# */;;#' \
    | mysql "$1"
}

if [[ "$MODO" == testar ]]; then
  mysql -e "DROP DATABASE IF EXISTS \`$TEMP\`; CREATE DATABASE \`$TEMP\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
  if ! carregar_em "$TEMP"; then
    mysql -e "DROP DATABASE IF EXISTS \`$TEMP\`"
    echo "RESTAURAÇÃO FALHOU (veja acima). O temporário foi apagado." >&2
    exit 2
  fi
  /opt/peopleflow/conferir-banco.sh "$TEMP"
  mysql -e "DROP DATABASE \`$TEMP\`"
  echo "RESTAURAÇÃO DE TESTE OK. O banco temporário foi apagado."
  exit 0
fi

[[ "${3:-}" == --confirmo ]] || { echo "Carregar no $DB exige --confirmo." >&2; exit 1; }
if systemctl is-active --quiet peopleflow; then echo "Pare o serviço antes: sudo systemctl stop peopleflow" >&2; exit 1; fi
TABELAS=$(mysql -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB'")
[[ "$TABELAS" == 0 ]] || { echo "O $DB já tem $TABELAS tabelas. Não carrego por cima (ver o roteiro de volta)." >&2; exit 1; }
carregar_em "$DB"
echo "Cópia carregada no $DB."
/opt/peopleflow/conferir-banco.sh "$DB"
