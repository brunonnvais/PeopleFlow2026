#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — ambiente dos pilotos (NSI-237, aprovado pelo Bruno em 15/12/2026): os passos de root, com a senha do deploy.
# Segunda instância no CT101: banco pf_homolog_pilotos, porta 5091, pasta /opt/peopleflow-pilotos, usuário de sistema
# peopleflow-pilotos, serviço peopleflow-pilotos. SÓ DADOS FICTÍCIOS: o .env não leva nenhuma chave de dado real (sem
# Vértice, sem chave do custo, sem chave do embaralhamento, sem P2P); os centros de custo vêm do simulador.
#
#   0. conferências (nada muda se alguma falhar): arquivos, sintaxe, MySQL 8.4, .env da homologação compatível
#   A. scripts novos em /opt/peopleflow (backup.sh, instalar.sh, conferir-banco.sh, listar-backups.sh, medir-recursos.sh)
#   B. usuário peopleflow-pilotos e pastas
#   C. .env dos pilotos GERADO AQUI (senhas novas, nunca mostradas); PF_TRUST_PROXY copiado do .env da homologação; SMTP
#      VAZIO (17/12: os pilotos usam só o SMTP de teste, ligado pelo smtp-teste-pilotos.sh; nunca a conta da homologação)
#   D. banco pf_homolog_pilotos, conta pf_app_pilotos@127.0.0.1 (só nesse banco) e leitura da cópia (pf_backup)
#   E. unidade do systemd (peopleflow-pilotos.service) e cópia diária às 02:30
#   F. firewall: as regras do ufw para a porta 5090 repetidas para a 5091 (o proxy do Henrique chega pelo mesmo caminho)
#   G. sudoers-deploy novo (validado com visudo -c antes): serviço dos pilotos, conferir-banco e leitura do journalctl
#   H. instala nos pilotos o MESMO pacote que está no ar na homologação (cria as tabelas) e confere /health/live na 5091
# Não toca no pf_homolog, no serviço peopleflow nem no .env da homologação (só lê dele PF_TRUST_PROXY).
# PODE RODAR DE NOVO: cada passo vê o que já está feito. Estado ambíguo → PARA, sem mexer.
#
# Antes (do computador do Bruno, pelo Claude, sem senha):
#   scp deploy/servidor/{pilotos-primeira-vez.sh,peopleflow-pilotos.service,sudoers-deploy,backup.sh,instalar.sh,conferir-banco.sh,listar-backups.sh,medir-recursos.sh} peopleflow-hmg:/tmp/pilotos/
# Rodar (Bruno, numa janela separada, digita a senha do deploy):
#   ssh -t peopleflow-hmg 'sudo bash /tmp/pilotos/pilotos-primeira-vez.sh'
# Nenhum valor de senha ou chave aparece na tela.
# =============================================================================
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }

AQUI=$(cd "$(dirname "$0")" && pwd)
HOMOLOG=/opt/peopleflow
APP_DIR=/opt/peopleflow-pilotos
USUARIO=peopleflow-pilotos
BANCO=pf_homolog_pilotos
CONTA=pf_app_pilotos
PORTA=5091
ORIGEM=https://peopleflow-teste.serbom.com.br
SCRIPTS=(backup.sh instalar.sh conferir-banco.sh listar-backups.sh medir-recursos.sh)

valor() { sed -n "s/^$1=//p" "$2" | tail -1 | tr -d '\r' | sed -E 's/^"(.*)"$/\1/'; }
novo_segredo() { head -c "$1" /dev/urandom | base64 -w0 | tr '+/' '-_' | tr -d '='; }
# A linha do .env da homologação como está (com as aspas, se tiver: o PF_SMTP_FROM tem "<" e ">"); ausente = vazia.
copiar_linha() { local linha; linha=$(grep -E "^$1=" "$HOMOLOG/.env" | tail -1 | tr -d '\r' || true); echo "${linha:-$1=}"; }

echo "######## 0. Conferências (nada muda se alguma falhar) ########"
for f in "${SCRIPTS[@]}" sudoers-deploy peopleflow-pilotos.service; do
  [[ -s "$AQUI/$f" ]] || { echo "PARADO: falta $AQUI/$f. Nada foi feito." >&2; exit 1; }
done
for f in "${SCRIPTS[@]}"; do bash -n "$AQUI/$f" || { echo "PARADO: erro de sintaxe em $f. Nada foi feito." >&2; exit 1; }; done
visudo -c -q -f "$AQUI/sudoers-deploy" || { echo "PARADO: sudoers-deploy inválido. Nada foi feito." >&2; exit 1; }
mysqladmin ping --silent 2>/dev/null || { echo "PARADO: o MySQL não responde. Nada foi feito." >&2; exit 1; }
versao=$(mysql -N -e 'SELECT VERSION()')
[[ "$versao" == 8.4.* ]] || { echo "PARADO: MySQL $versao (esperado 8.4.x). Nada foi feito." >&2; exit 1; }
# O instalar.sh novo confere banco e porta do .env: a homologação tem de passar nessa conferência ANTES da troca.
[[ "$(valor PF_DB_NAME "$HOMOLOG/.env")" == pf_homolog && "$(valor PF_HTTP_PORT "$HOMOLOG/.env")" == 5090 ]] \
  || { echo "PARADO: o .env da homologação não tem PF_DB_NAME=pf_homolog e PF_HTTP_PORT=5090. Nada foi feito." >&2; exit 1; }
[[ -s "$HOMOLOG/segredos/backup.cnf" ]] || { echo "PARADO: falta $HOMOLOG/segredos/backup.cnf. Nada foi feito." >&2; exit 1; }
COMMIT=$(sed -n 's/^commit=//p' "$HOMOLOG/VERSAO" | head -1)
PACOTE=$(ls -1t "$HOMOLOG"/releases/peopleflow-*-"$COMMIT".tar.gz 2>/dev/null | head -1 || true)
[[ -n "$COMMIT" && -s "$PACOTE" ]] || { echo "PARADO: não achei em releases/ o pacote da versão no ar ($COMMIT). Nada foi feito." >&2; exit 1; }
echo "MySQL $versao; homologação compatível; pacote dos pilotos: $(basename "$PACOTE")."

echo "######## A. Scripts novos em $HOMOLOG ########"
for f in "${SCRIPTS[@]}"; do install -m 0755 -o root -g root "$AQUI/$f" "$HOMOLOG/$f"; done
echo "Instalados: ${SCRIPTS[*]}"

echo "######## B. Usuário e pastas ########"
id -u "$USUARIO" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$USUARIO"
install -d -m 0755 -o root -g root "$APP_DIR"
[[ -d "$APP_DIR/app" ]] || install -d -m 0750 -o "$USUARIO" -g "$USUARIO" "$APP_DIR/app"
echo "Usuário $USUARIO e $APP_DIR prontos."

echo "######## C. .env dos pilotos ########"
if [[ -s "$APP_DIR/.env" ]]; then
  echo "O .env dos pilotos já existia (rodada anterior); nada mudou."
else
  # Só o que não é dado real. Proxy: o mesmo da homologação. SMTP vazio: o dos pilotos é o de teste (smtp-teste-pilotos.sh).
  ( umask 077
    {
      echo '# PeopleFlow — ambiente dos pilotos (NSI-237). Gerado pelo pilotos-primeira-vez.sh. SÓ DADOS FICTÍCIOS. Nunca no Git.'
      echo 'PF_ENV=homologacao'
      echo "PF_HTTP_PORT=$PORTA"
      echo 'PF_BIND_HOST=0.0.0.0'
      echo "PF_PUBLIC_ORIGIN=$ORIGEM"
      copiar_linha PF_TRUST_PROXY
      echo 'PF_LIMITE_IP_LOGIN=0'
      echo 'PF_LIMITE_IP_ESQUECI_SENHA=0'
      echo 'PF_LIMITE_IP_LINK=0'
      echo 'PF_LOG_LEVEL=info'
      echo 'PF_DB_HOST=127.0.0.1'
      echo 'PF_DB_PORT=3306'
      echo "PF_DB_NAME=$BANCO"
      echo "PF_DB_USER=$CONTA"
      echo "PF_DB_PASSWORD=$(novo_segredo 32)"
      echo "PF_JWT_SECRET=$(novo_segredo 48)"
      echo '# Centros de custo fictícios (simulador). Sem Vértice, sem chave do custo, sem embaralhamento, sem P2P: nada real.'
      echo 'PF_CC_SOURCE=simulador'
      for chave in PF_SMTP_HOST PF_SMTP_PORT PF_SMTP_SECURITY PF_SMTP_USER PF_SMTP_PASSWORD PF_SMTP_FROM; do echo "$chave="; done
    } > "$APP_DIR/.env.novo" )
  chown "$USUARIO":"$USUARIO" "$APP_DIR/.env.novo"
  chmod 0600 "$APP_DIR/.env.novo"
  mv "$APP_DIR/.env.novo" "$APP_DIR/.env"
  echo ".env dos pilotos gerado (senhas novas, nenhuma mostrada)."
fi
# Conferência do .env, existindo de antes ou não: banco, porta, ambiente e NENHUMA chave de dado real.
[[ "$(valor PF_DB_NAME "$APP_DIR/.env")" == "$BANCO" && "$(valor PF_HTTP_PORT "$APP_DIR/.env")" == "$PORTA" \
  && "$(valor PF_ENV "$APP_DIR/.env")" == homologacao ]] || { echo "PARADO: o .env dos pilotos não aponta para $BANCO/$PORTA/homologacao." >&2; exit 1; }
for proibida in PF_VERTICE_URL PF_VERTICE_CHAVE PF_VERTICE_USUARIO PF_VERTICE_SENHA PF_COST_KEY PF_SCRAMBLE_KEY PF_P2P_TOKEN PF_P2P_SOURCE PF_EMBARALHAR_DADO_REAL PF_MASCARAR_SALARIO; do
  [[ -z "$(valor "$proibida" "$APP_DIR/.env")" ]] || { echo "PARADO: o .env dos pilotos tem $proibida (chave de dado real)." >&2; exit 1; }
done
SENHA_APP=$(valor PF_DB_PASSWORD "$APP_DIR/.env")
[[ "$SENHA_APP" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { echo "PARADO: PF_DB_PASSWORD dos pilotos fora do formato (base64url)." >&2; exit 1; }
echo ".env dos pilotos conferido (banco, porta, ambiente; sem chave de dado real)."

echo "######## D. Banco $BANCO e contas ########"
# A conta é só dos pilotos e a senha vem do .env acima: criar ou realinhar a senha é seguro (não há outro uso dela).
# As senhas vão pela entrada padrão do mysql, nunca pela linha de comando.
mysql <<SQL
CREATE DATABASE IF NOT EXISTS \`$BANCO\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$CONTA'@'127.0.0.1' IDENTIFIED BY '$SENHA_APP';
ALTER USER '$CONTA'@'127.0.0.1' IDENTIFIED BY '$SENHA_APP';
GRANT ALL PRIVILEGES ON \`$BANCO\`.* TO '$CONTA'@'127.0.0.1';
GRANT SELECT, SHOW VIEW, TRIGGER, EVENT, LOCK TABLES ON \`$BANCO\`.* TO 'pf_backup'@'localhost';
FLUSH PRIVILEGES;
SQL
unset SENHA_APP
# A conta dos pilotos NÃO enxerga o pf_homolog (conferência, não suposição).
if grep -q '`pf_homolog`' <<< "$(mysql -N -e "SHOW GRANTS FOR '$CONTA'@'127.0.0.1'")"; then
  echo "PARADO: a conta $CONTA tem permissão no pf_homolog. Chame o Claude/Bruno." >&2; exit 1
fi
echo "Banco $BANCO, conta $CONTA@127.0.0.1 (só nele) e leitura da cópia (pf_backup) prontos."

echo "######## E. Serviço e cópia diária ########"
install -m 0644 -o root -g root "$AQUI/peopleflow-pilotos.service" /etc/systemd/system/peopleflow-pilotos.service
systemctl daemon-reload
systemctl enable peopleflow-pilotos >/dev/null 2>&1
cat > /etc/cron.d/peopleflow-pilotos-backup <<CRON
# Cópia do banco dos pilotos todo dia às 02:30 (Brasília), guardando as 14 mais novas (rotação separada da homologação).
MAILTO=""
30 2 * * * root $HOMOLOG/backup.sh $BANCO >> /var/backups/peopleflow/backup.log 2>&1
CRON
chmod 0644 /etc/cron.d/peopleflow-pilotos-backup
echo "Unidade peopleflow-pilotos instalada e habilitada; cópia diária às 02:30."

echo "######## F. Firewall (porta $PORTA) ########"
if command -v ufw >/dev/null && grep -q '^Status: active' <<< "$(ufw status)"; then
  mapfile -t regras < <(ufw show added | grep -E '^ufw ' | grep -E '(port |^ufw [a-z]+ )5090(/tcp)?( |$)' || true)
  if (( ${#regras[@]} == 0 )); then
    echo "Nenhuma regra do ufw cita a 5090 (ela passa pela política geral); nada a repetir para a $PORTA."
  else
    for regra in "${regras[@]}"; do
      # O comentário da regra original (pode ter espaços e aspas) sai; a nova leva o seu.
      nova=$(sed -E -e "s/ comment .*$//" -e "s/(^|[ :])5090(\/tcp)?( |$)/\1$PORTA\2\3/g" <<< "$regra")
      read -r -a partes <<< "$nova"
      ufw "${partes[@]:1}" comment 'PeopleFlow pilotos (NSI-237)' >/dev/null
      echo "  $nova"
    done
  fi
  ufw status | grep -E "\b($PORTA|5090)\b" || true
else
  echo "ufw inativo: nada a fazer."
fi

echo "######## G. sudo do deploy (lista curta, sem senha) ########"
install -m 0440 -o root -g root "$AQUI/sudoers-deploy" /etc/sudoers.d/90-deploy-peopleflow
visudo -c -q
echo "sudoers-deploy instalado e validado."

echo "######## H. Aplicação nos pilotos ($(basename "$PACOTE")) ########"
"$HOMOLOG/instalar.sh" "$PACOTE" "$BANCO"

echo
echo "PILOTOS PRONTOS na porta $PORTA (banco $BANCO, vazio de pessoas). Daqui em diante, sem senha:"
echo "  publicar:  .\\deploy\\servidor\\enviar.ps1 -Banco $BANCO -Pacote <pacote>"
echo "  cópia:     ssh peopleflow-hmg 'sudo $HOMOLOG/backup.sh $BANCO antes-<versao>'"
echo "  log:       ssh peopleflow-hmg 'sudo journalctl -u peopleflow-pilotos -n 200 --no-pager'"
echo "Falta (depois que o Henrique publicar $ORIGEM): o 1º administrador dos pilotos (criar-primeiro-admin.js, com senha)."
