#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — cria o banco pf_homolog e as duas contas (roda UMA vez, com sudo, depois que os segredos chegaram)
#
#   sudo /opt/peopleflow/criar-banco.sh
#
# - pf_app@'127.0.0.1': a aplicação (todas as permissões só no pf_homolog), por TCP no 127.0.0.1 — o cnf tem skip-name-resolve,
#   então 127.0.0.1 NÃO casa com 'localhost' (02/12/2026). Senha: PF_DB_PASSWORD do /opt/peopleflow/.env.
# - pf_backup@localhost: a cópia de segurança (leitura do pf_homolog). Senha: /opt/peopleflow/segredos/backup.cnf.
# As senhas são NOVAS (geradas pelo gerar-env-servidor.ps1), não as da 8443: servidor novo não herda credencial.
# O root do MySQL entra só pelo socket (auth_socket), sem senha, e só de dentro da máquina.
# Nunca mostra uma senha: elas vão para o MySQL pela entrada padrão, não pela linha de comando.
# =============================================================================
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }

ENV_FILE=/opt/peopleflow/.env
BACKUP_CNF=/opt/peopleflow/segredos/backup.cnf
[[ -s "$ENV_FILE" ]] || { echo "Falta $ENV_FILE." >&2; exit 1; }
[[ -s "$BACKUP_CNF" ]] || { echo "Falta $BACKUP_CNF." >&2; exit 1; }

value() { sed -n "s/^$1=//p" "$2" | head -1 | sed -E 's/^"(.*)"$/\1/'; }
APP_PASSWORD=$(value PF_DB_PASSWORD "$ENV_FILE")
BACKUP_PASSWORD=$(value password "$BACKUP_CNF")
[[ -n "$APP_PASSWORD" && -n "$BACKUP_PASSWORD" ]] || { echo "Senha ausente no .env ou no backup.cnf." >&2; exit 1; }
# As senhas são geradas em base64url (letras, números, "-" e "_"): nada que precise de escape no SQL.
[[ "$APP_PASSWORD$BACKUP_PASSWORD" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "Senha fora do formato esperado (base64url)." >&2; exit 1; }

if mysql -N -e "SHOW DATABASES LIKE 'pf_homolog'" | grep -q pf_homolog; then
  echo "O banco pf_homolog já existe. Nada foi feito (este script não apaga nem recria)." >&2
  exit 1
fi

mysql <<SQL
CREATE DATABASE \`pf_homolog\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'pf_app'@'127.0.0.1' IDENTIFIED BY '${APP_PASSWORD}';
GRANT ALL PRIVILEGES ON \`pf_homolog\`.* TO 'pf_app'@'127.0.0.1';
CREATE USER 'pf_backup'@'localhost' IDENTIFIED BY '${BACKUP_PASSWORD}';
GRANT SELECT, SHOW VIEW, TRIGGER, EVENT, LOCK TABLES ON \`pf_homolog\`.* TO 'pf_backup'@'localhost';
GRANT ALL PRIVILEGES ON \`pf_homolog_restauracao\`.* TO 'pf_backup'@'localhost';
FLUSH PRIVILEGES;
SQL
echo "Banco pf_homolog e contas pf_app e pf_backup criados (pf_app em 127.0.0.1, pf_backup em localhost)."
