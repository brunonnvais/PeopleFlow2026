#!/bin/bash
# b10 — Executado UMA vez pelo container na criação do volume: o banco pf_homolog e um usuário que SÓ acessa esse banco.
set -euo pipefail

mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<SQL
CREATE DATABASE IF NOT EXISTS \`${PF_DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '${PF_DB_USER}'@'%' IDENTIFIED BY '${PF_DB_PASSWORD}';
GRANT ALL PRIVILEGES ON \`${PF_DB_NAME}\`.* TO '${PF_DB_USER}'@'%';
FLUSH PRIVILEGES;
SQL
