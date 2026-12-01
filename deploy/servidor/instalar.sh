#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — instala no CT101 o pacote que chegou por scp (chamado pelo enviar.ps1; também serve à mão)
#
#   sudo /opt/peopleflow/instalar.sh /opt/peopleflow/releases/peopleflow-AAAAMMDD-HHMMSS-<commit>.tar.gz
#
# VOLTAR À VERSÃO ANTERIOR = rodar este mesmo script com o pacote anterior (ele continua em releases/). As migrações só
# acrescentam: com as novas já aplicadas, o "migrate deploy" do pacote antigo não tem nada a fazer e a versão anterior volta
# sem mexer em dado. Restaurar o BANCO é outra coisa (restaurar.sh) e só com ordem do Bruno.
# Guarda os 3 pacotes mais novos em releases/ (o disco é de 19,5 GB, cada pacote tem ~60 MB).
# =============================================================================
set -euo pipefail

PACOTE="${1:?informe o .tar.gz do pacote}"
APP_DIR=/opt/peopleflow
USUARIO=peopleflow
PORTA=5090
GUARDAR=3

[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }
[[ -s "$PACOTE" ]] || { echo "Pacote vazio ou inexistente: $PACOTE" >&2; exit 1; }
[[ "$(realpath "$PACOTE")" == "$APP_DIR/releases/"* ]] || { echo "O pacote tem de estar em $APP_DIR/releases/." >&2; exit 1; }
[[ -s "$APP_DIR/.env" ]] || { echo "Falta $APP_DIR/.env (segredos)." >&2; exit 1; }

# O sha256 que veio do computador do Bruno, se veio junto: pacote alterado no caminho não é instalado.
if [[ -s "$PACOTE.sha256" ]]; then
  ( cd "$(dirname "$PACOTE")" && sha256sum -c --status "$(basename "$PACOTE").sha256" ) \
    || { echo "O sha256 do pacote não confere. Nada foi instalado." >&2; exit 1; }
  echo "sha256 do pacote conferido."
fi

NOVO="$APP_DIR/app.novo"
rm -rf "$NOVO"
install -d -m 0750 -o "$USUARIO" -g "$USUARIO" "$NOVO"

echo "== 1/5 Abrindo o pacote =="
tar -xzf "$PACOTE" -C "$NOVO"
[[ -f "$NOVO/src/server/index.js" ]] || { rm -rf "$NOVO"; echo "Pacote sem src/server/index.js. Não instalo." >&2; exit 1; }
[[ -d "$NOVO/prisma/migrations" ]] || { rm -rf "$NOVO"; echo "Pacote sem migrações. Não instalo." >&2; exit 1; }
chown -R "$USUARIO":"$USUARIO" "$NOVO"
cat "$NOVO/VERSAO"
# A versão aparece nas telas e no /api/ambiente (PF_VERSION): a do pacote, só com os caracteres que a configuração aceita.
VERSAO=$(sed -n 's/^versao=//p' "$NOVO/VERSAO" | head -1 | tr -c 'A-Za-z0-9._/\n-' '-' | cut -c1-80)
if [[ -n "$VERSAO" ]]; then
  if grep -q '^PF_VERSION=' "$APP_DIR/.env"; then sed -i "s#^PF_VERSION=.*#PF_VERSION=$VERSAO#" "$APP_DIR/.env"
  else echo "PF_VERSION=$VERSAO" >> "$APP_DIR/.env"; fi
fi

echo "== 2/5 Migrações (prisma migrate deploy, e nada mais) =="
# Antes de trocar a aplicação: a migração só acrescenta, e a versão antiga continua funcionando com a tabela nova.
# Nunca "migrate dev" nem "db push": alteram o banco por conta própria a partir do schema (perda de dado).
# O .env é lido pelo Node (--env-file), como faz o serviço; o scripts/db-migrate.js monta a URL do banco sem mostrá-la.
( cd "$NOVO" && sudo -u "$USUARIO" node --env-file="$APP_DIR/.env" scripts/db-migrate.js )

echo "== 3/5 Trocando a aplicação =="
systemctl stop peopleflow 2>/dev/null || true
rm -rf "$APP_DIR/app.anterior"
[[ -d "$APP_DIR/app" ]] && mv "$APP_DIR/app" "$APP_DIR/app.anterior"
mv "$NOVO" "$APP_DIR/app"
cp "$APP_DIR/app/VERSAO" "$APP_DIR/VERSAO"

echo "== 4/5 Subindo =="
systemctl enable peopleflow >/dev/null 2>&1 || true
systemctl start peopleflow

echo "== 5/5 Conferindo =="
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORTA/health/live"; then
    echo "No ar: /health/live respondeu."
    systemctl --no-pager --lines=0 status peopleflow | head -4
    # Só os 3 pacotes mais novos (o que acabou de subir é um deles).
    ls -1t "$APP_DIR"/releases/peopleflow-*.tar.gz 2>/dev/null | tail -n +$((GUARDAR + 1)) | while read -r velho; do
      rm -f "$velho" "$velho.sha256"
    done
    "$APP_DIR/medir-recursos.sh" || true
    exit 0
  fi
  sleep 2
done

echo "NÃO SUBIU em 60 s. Últimas linhas do log:" >&2
journalctl -u peopleflow -n 40 --no-pager >&2
echo >&2
echo "Para voltar à versão anterior (código): sudo $APP_DIR/instalar.sh <o pacote anterior em $APP_DIR/releases/>" >&2
exit 1
