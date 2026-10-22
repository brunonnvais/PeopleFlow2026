#!/bin/bash
# 1.1-A11 — Roda UMA vez, na criação do volume do banco: o banco pf_homolog, a conta do app (só esse banco) e a conta da cópia
# de segurança (leitura do pf_homolog e o banco temporário do teste de restauração). Senhas do volume interno "segredos".
set -euo pipefail

APP_PASSWORD="$(cat /segredos/db_password)"
BACKUP_PASSWORD="$(cat /segredos/backup_db_password)"

mysql -uroot -p"${MYSQL_ROOT_PASSWORD:-$(cat /segredos/mysql_root_password)}" <<SQL
CREATE DATABASE IF NOT EXISTS \`pf_homolog\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'pf_app'@'%' IDENTIFIED BY '${APP_PASSWORD}';
GRANT ALL PRIVILEGES ON \`pf_homolog\`.* TO 'pf_app'@'%';
CREATE USER IF NOT EXISTS 'pf_backup'@'%' IDENTIFIED BY '${BACKUP_PASSWORD}';
GRANT SELECT, SHOW VIEW, TRIGGER, EVENT, LOCK TABLES ON \`pf_homolog\`.* TO 'pf_backup'@'%';
GRANT ALL PRIVILEGES ON \`pf_homolog_restauracao\`.* TO 'pf_backup'@'%';
FLUSH PRIVILEGES;
SQL
