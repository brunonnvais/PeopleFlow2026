#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — SMTP de TESTE do ambiente dos pilotos (decisão do Bruno, 17/12/2026, ligada à D53). Passos de root.
# Um Mailpit no CT101 que CAPTURA os e-mails da instância dos pilotos e não entrega nada para fora (sem relay; o serviço só
# fala com a própria máquina). A homologação real (peopleflow, 5090, pf_homolog) não é tocada.
#
#   0. conferências (nada muda se alguma falhar): arquivos, sha256 do Mailpit, .env dos pilotos, .env da homologação
#   A. usuário de sistema mailpit-pilotos, binário em /opt/mailpit-pilotos, dados em /var/lib/mailpit-pilotos
#   B. autoridade e certificado do SMTP gerados AQUI (a chave nunca sai do CT101), para 127.0.0.1
#   C. serviço mailpit-pilotos (SMTP 127.0.0.1:1026 com STARTTLS obrigatório; caixa 127.0.0.1:8026)
#   D. o serviço dos pilotos passa a confiar nessa autoridade (NODE_EXTRA_CA_CERTS, por um drop-in do systemd)
#   E. .env dos pilotos: PF_SMTP_* apontando para o Mailpit (cópia do .env antes da troca, ao lado dele)
#   F. reinicia os pilotos, confere /health/live na 5091 e manda UM e-mail de conferência pelo transporte do próprio
#      PeopleFlow; confere que ele chegou à caixa e que o .env da homologação não mudou
# PODE RODAR DE NOVO: cada passo vê o que já está feito. Estado ambíguo → PARA, sem mexer.
#
# Antes (do computador do Bruno, com a VPN):
#   scp deploy/servidor/{smtp-teste-pilotos.sh,mailpit-pilotos.service} dist/servidor/mailpit-linux-amd64.tar.gz peopleflow-hmg:/tmp/pilotos-smtp/
# Rodar (Bruno, digita a senha do deploy):
#   ssh -t peopleflow-hmg 'sudo bash /tmp/pilotos-smtp/smtp-teste-pilotos.sh'
# Ver os e-mails capturados (do computador do Bruno, com a VPN; deixar a janela aberta):
#   ssh -N -L 8028:127.0.0.1:8026 peopleflow-hmg      e abrir http://localhost:8028
# Voltar atrás:
#   sudo systemctl disable --now mailpit-pilotos
#   sudo rm /etc/systemd/system/peopleflow-pilotos.service.d/smtp-teste.conf && sudo systemctl daemon-reload
#   sudo cp -p /opt/peopleflow-pilotos/.env.antes-smtp-teste-<data> /opt/peopleflow-pilotos/.env && sudo systemctl restart peopleflow-pilotos
#   (sem SMTP, criar usuário volta a responder 503 — D53)
# Nenhuma senha ou chave aparece na tela.
# =============================================================================
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }

AQUI=$(cd "$(dirname "$0")" && pwd)
HOMOLOG_ENV=/opt/peopleflow/.env
PILOTOS=/opt/peopleflow-pilotos
PILOTOS_ENV=$PILOTOS/.env
USUARIO=mailpit-pilotos
BIN_DIR=/opt/mailpit-pilotos
DADOS=/var/lib/mailpit-pilotos
CERTS=/etc/mailpit-pilotos
DROPIN_DIR=/etc/systemd/system/peopleflow-pilotos.service.d
SMTP_PORTA=1026
CAIXA_PORTA=8026
PILOTOS_PORTA=5091
# Mailpit v1.21.8 (a mesma versão do SMTP de teste da 8443), linux-amd64, baixado do GitHub do projeto em 17/12/2026.
# O projeto não publica soma para esta versão: vale a soma da cópia conferida no computador do Bruno.
MAILPIT_TGZ=mailpit-linux-amd64.tar.gz
MAILPIT_SHA256=0a75353c9e784d41189be7148d8b0e021f68e1bd7f29b521131b7cf50b396d97
REMETENTE='PeopleFlow pilotos (teste) <peopleflow-pilotos@teste.invalid>'

valor() { sed -n "s/^$1=//p" "$2" | tail -1 | tr -d '\r' | sed -E 's/^"(.*)"$/\1/'; }
porta_aberta() { (: </dev/tcp/127.0.0.1/"$1") 2>/dev/null; }
espera_porta() { local i; for i in $(seq 1 30); do porta_aberta "$1" && return 0; sleep 1; done; return 1; }

echo "######## 0. Conferências (nada muda se alguma falhar) ########"
for f in "$MAILPIT_TGZ" mailpit-pilotos.service; do
  [[ -s "$AQUI/$f" ]] || { echo "PARADO: falta $AQUI/$f. Nada foi feito." >&2; exit 1; }
done
soma=$(sha256sum "$AQUI/$MAILPIT_TGZ" | cut -d' ' -f1)
[[ "$soma" == "$MAILPIT_SHA256" ]] || { echo "PARADO: o $MAILPIT_TGZ não é o conferido (sha256 diferente). Nada foi feito." >&2; exit 1; }
command -v openssl >/dev/null || { echo "PARADO: falta o openssl. Nada foi feito." >&2; exit 1; }
[[ -s "$PILOTOS_ENV" ]] || { echo "PARADO: falta $PILOTOS_ENV (o ambiente dos pilotos não está instalado). Nada foi feito." >&2; exit 1; }
[[ "$(valor PF_DB_NAME "$PILOTOS_ENV")" == pf_homolog_pilotos && "$(valor PF_HTTP_PORT "$PILOTOS_ENV")" == "$PILOTOS_PORTA" ]] \
  || { echo "PARADO: $PILOTOS_ENV não é o dos pilotos (pf_homolog_pilotos/$PILOTOS_PORTA). Nada foi feito." >&2; exit 1; }
[[ -s "$HOMOLOG_ENV" ]] || { echo "PARADO: falta $HOMOLOG_ENV. Nada foi feito." >&2; exit 1; }
[[ "$(valor PF_DB_NAME "$HOMOLOG_ENV")" == pf_homolog ]] || { echo "PARADO: $HOMOLOG_ENV não é o da homologação. Nada foi feito." >&2; exit 1; }
# Isolamento: a homologação real nunca aponta para o SMTP de teste.
if [[ "$(valor PF_SMTP_PORT "$HOMOLOG_ENV")" == "$SMTP_PORTA" ]] || grep -q "$CERTS" "$HOMOLOG_ENV"; then
  echo "PARADO: o .env da homologação aponta para o SMTP de teste dos pilotos. Nada foi feito." >&2; exit 1
fi
SOMA_HOMOLOG=$(sha256sum "$HOMOLOG_ENV" | cut -d' ' -f1)
# As portas do Mailpit: livres, ou já do serviço mailpit-pilotos (rodada anterior).
if ! systemctl is-active --quiet mailpit-pilotos; then
  for p in $SMTP_PORTA $CAIXA_PORTA; do
    porta_aberta "$p" && { echo "PARADO: a porta 127.0.0.1:$p já está em uso por outro programa. Nada foi feito." >&2; exit 1; }
  done
fi
echo "Conferido: Mailpit v1.21.8 (sha256 ok), .env dos pilotos e da homologação, portas $SMTP_PORTA e $CAIXA_PORTA."

echo "######## A. Usuário, binário e pastas ########"
if ! id "$USUARIO" >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir "$DADOS" --shell /usr/sbin/nologin "$USUARIO"
  echo "Usuário $USUARIO criado."
fi
install -d -o root -g root -m 0755 "$BIN_DIR"
install -d -o "$USUARIO" -g "$USUARIO" -m 0700 "$DADOS"
install -d -o root -g root -m 0755 "$CERTS"   # ca.crt e smtp.crt públicos; as chaves com permissão própria
tmp=$(mktemp -d)
tar -xzf "$AQUI/$MAILPIT_TGZ" -C "$tmp" mailpit
if ! cmp -s "$tmp/mailpit" "$BIN_DIR/mailpit" 2>/dev/null; then
  install -o root -g root -m 0755 "$tmp/mailpit" "$BIN_DIR/mailpit"
  BIN_MUDOU=1
  echo "Binário instalado: $("$BIN_DIR/mailpit" version | head -1)."
else
  BIN_MUDOU=0
  echo "Binário já estava instalado."
fi
rm -rf "$tmp"

echo "######## B. Autoridade e certificado (gerados aqui) ########"
if [[ -s "$CERTS/ca.crt" && -s "$CERTS/smtp.crt" && -s "$CERTS/smtp.key" ]]; then
  echo "Certificados já existiam."
elif [[ -e "$CERTS/ca.crt" || -e "$CERTS/smtp.crt" || -e "$CERTS/smtp.key" ]]; then
  echo "PARADO: $CERTS está pela metade (algum certificado falta). Confira antes de rodar de novo." >&2; exit 1
else
  ( umask 077
    cfg=$(mktemp)
    printf '[req]\ndistinguished_name=dn\n[dn]\n[ext]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n' > "$cfg"
    openssl req -x509 -newkey rsa:3072 -nodes -days 1095 -subj '/CN=PeopleFlow pilotos - SMTP de teste (CT101)' \
      -keyout "$CERTS/ca.key" -out "$CERTS/ca.crt" 2>/dev/null
    openssl req -newkey rsa:3072 -nodes -subj '/CN=127.0.0.1' -keyout "$CERTS/smtp.key" -out "$CERTS/smtp.csr" 2>/dev/null
    openssl x509 -req -in "$CERTS/smtp.csr" -CA "$CERTS/ca.crt" -CAkey "$CERTS/ca.key" -CAcreateserial -days 825 \
      -extfile "$cfg" -extensions ext -out "$CERTS/smtp.crt" 2>/dev/null
    rm -f "$cfg" "$CERTS/smtp.csr" )
  chown root:root "$CERTS/ca.key" && chmod 0600 "$CERTS/ca.key"
  chown root:"$USUARIO" "$CERTS/smtp.key" && chmod 0640 "$CERTS/smtp.key"
  chmod 0644 "$CERTS/ca.crt" "$CERTS/smtp.crt"
  rm -f "$CERTS/ca.srl"
  echo "Autoridade e certificado gerados (a chave da autoridade fica só para o root)."
fi
openssl verify -CAfile "$CERTS/ca.crt" "$CERTS/smtp.crt" >/dev/null || { echo "PARADO: o certificado não confere com a autoridade." >&2; exit 1; }

echo "######## C. Serviço mailpit-pilotos ########"
if ! cmp -s "$AQUI/mailpit-pilotos.service" /etc/systemd/system/mailpit-pilotos.service 2>/dev/null; then
  install -o root -g root -m 0644 "$AQUI/mailpit-pilotos.service" /etc/systemd/system/mailpit-pilotos.service
  systemctl daemon-reload
  UNIT_MUDOU=1
else
  UNIT_MUDOU=0
fi
systemctl enable mailpit-pilotos >/dev/null 2>&1 || true
if (( UNIT_MUDOU || BIN_MUDOU )) || ! systemctl is-active --quiet mailpit-pilotos; then systemctl restart mailpit-pilotos; fi
espera_porta $SMTP_PORTA && espera_porta $CAIXA_PORTA \
  || { echo "PARADO: o mailpit-pilotos não abriu as portas $SMTP_PORTA/$CAIXA_PORTA (veja: journalctl -u mailpit-pilotos)." >&2; exit 1; }
echo "mailpit-pilotos no ar (SMTP 127.0.0.1:$SMTP_PORTA, caixa 127.0.0.1:$CAIXA_PORTA)."

echo "######## D. Os pilotos confiam na autoridade do SMTP de teste ########"
install -d -o root -g root -m 0755 "$DROPIN_DIR"
DROPIN_NOVO=$(printf '# Instalado pelo smtp-teste-pilotos.sh (17/12/2026): só a instância dos pilotos confia no SMTP de teste.\n[Service]\nEnvironment=NODE_EXTRA_CA_CERTS=%s/ca.crt\n' "$CERTS")
if [[ "$(cat "$DROPIN_DIR/smtp-teste.conf" 2>/dev/null)" != "$DROPIN_NOVO" ]]; then
  printf '%s\n' "$DROPIN_NOVO" > "$DROPIN_DIR/smtp-teste.conf"
  chmod 0644 "$DROPIN_DIR/smtp-teste.conf"
  systemctl daemon-reload
  REINICIAR=1
  echo "Drop-in instalado."
else
  REINICIAR=0
  echo "Drop-in já estava instalado."
fi

echo "######## E. .env dos pilotos ########"
declare -A QUERO=([PF_SMTP_HOST]=127.0.0.1 [PF_SMTP_PORT]=$SMTP_PORTA [PF_SMTP_SECURITY]=starttls [PF_SMTP_USER]='' [PF_SMTP_PASSWORD]='' [PF_SMTP_FROM]="$REMETENTE")
CHAVES=(PF_SMTP_HOST PF_SMTP_PORT PF_SMTP_SECURITY PF_SMTP_USER PF_SMTP_PASSWORD PF_SMTP_FROM)
igual=1
for k in "${CHAVES[@]}"; do [[ "$(valor "$k" "$PILOTOS_ENV")" == "${QUERO[$k]}" && $(grep -c "^$k=" "$PILOTOS_ENV") -eq 1 ]] || igual=0; done
if (( igual )); then
  echo "O .env dos pilotos já aponta para o SMTP de teste."
else
  copia="$PILOTOS_ENV.antes-smtp-teste-$(date +%Y%m%d-%H%M%S)"
  cp -p "$PILOTOS_ENV" "$copia"
  ( umask 077
    grep -v -E "^(PF_SMTP_HOST|PF_SMTP_PORT|PF_SMTP_SECURITY|PF_SMTP_USER|PF_SMTP_PASSWORD|PF_SMTP_FROM)=" "$PILOTOS_ENV" > "$PILOTOS_ENV.novo" || true
    {
      echo '# SMTP de TESTE (Bruno, 17/12/2026; D53): o Mailpit do CT101 captura tudo, nada sai para fora. Ver smtp-teste-pilotos.sh.'
      for k in "${CHAVES[@]}"; do
        if [[ $k == PF_SMTP_FROM ]]; then echo "$k=\"${QUERO[$k]}\""; else echo "$k=${QUERO[$k]}"; fi
      done
    } >> "$PILOTOS_ENV.novo" )
  chown --reference="$PILOTOS_ENV" "$PILOTOS_ENV.novo"
  chmod 0600 "$PILOTOS_ENV.novo"
  mv "$PILOTOS_ENV.novo" "$PILOTOS_ENV"
  REINICIAR=1
  echo "PF_SMTP_* trocados (cópia de antes: $(basename "$copia"))."
fi

echo "######## F. Reinício e conferências ########"
if (( REINICIAR )); then systemctl restart peopleflow-pilotos; fi
ok=0
for i in $(seq 1 40); do
  if node -e "fetch('http://127.0.0.1:$PILOTOS_PORTA/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"; then ok=1; break; fi
  sleep 1
done
(( ok )) || { echo "PARADO: /health/live da 5091 não respondeu. Veja: journalctl -u peopleflow-pilotos -n 50. Voltar atrás: cabeçalho deste script." >&2; exit 1; }
echo "/health/live da 5091: ok."

# Um e-mail de conferência pelo transporte do próprio PeopleFlow, com o usuário e a confiança do serviço dos pilotos.
ASSUNTO="Conferencia do SMTP de teste dos pilotos $(date +%Y%m%d-%H%M%S)"
APP_TRANSPORTE=$PILOTOS/app/src/server/adapters/email/smtp-transport.js
runuser -u peopleflow-pilotos -- env NODE_EXTRA_CA_CERTS="$CERTS/ca.crt" ASSUNTO="$ASSUNTO" REMETENTE="$REMETENTE" \
  node --input-type=module -e "
    const { createSmtpTransport } = await import('$APP_TRANSPORTE');
    const t = createSmtpTransport({ host: '127.0.0.1', port: $SMTP_PORTA, security: 'starttls', user: null, password: null });
    await t.send({ from: process.env.REMETENTE, to: 'conferencia@teste.invalid', subject: process.env.ASSUNTO, text: 'Teste do SMTP de teste. Pode apagar.' });
    t.close();" \
  || { echo "PARADO: o e-mail de conferência não foi aceito pelo SMTP de teste (STARTTLS/certificado)." >&2; exit 1; }
chegou=0
for i in $(seq 1 10); do
  if ASSUNTO="$ASSUNTO" node -e "
    fetch('http://127.0.0.1:$CAIXA_PORTA/api/v1/search?query='+encodeURIComponent('subject:\"'+process.env.ASSUNTO+'\"'))
      .then(r=>r.json()).then(j=>process.exit(j.messages_count>0?0:1),()=>process.exit(1))"; then chegou=1; break; fi
  sleep 1
done
(( chegou )) || { echo "PARADO: o e-mail de conferência não apareceu na caixa do Mailpit." >&2; exit 1; }
echo "E-mail de conferência capturado na caixa (não saiu do CT101)."
[[ "$(sha256sum "$HOMOLOG_ENV" | cut -d' ' -f1)" == "$SOMA_HOMOLOG" ]] || { echo "ATENÇÃO: o .env da homologação mudou durante a rodada!" >&2; exit 1; }
echo "O .env da homologação não mudou."
echo
echo "PRONTO. Ver os e-mails: ssh -N -L 8028:127.0.0.1:$CAIXA_PORTA peopleflow-hmg  →  http://localhost:8028"
