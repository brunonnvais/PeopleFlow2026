#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — teste do smtp-teste-pilotos.sh (SMTP de teste dos pilotos, 17/12/2026) num container DESCARTÁVEL, como root.
# Roda de verdade: o script, o Mailpit (o mesmo binário conferido), o openssl e o transporte SMTP do PeopleFlow (nodemailer).
# Dublês: systemctl (sobe o Mailpit com a linha ExecStart da unidade; os pilotos viram um /health/live fictício na 5091).
# Tudo fictício. Nunca no CT101: recusa fora de um container.
#
# Rodar (na raiz deste repositório; APP = uma cópia do código com node_modules, ex.: a worktree da develop):
#   MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD:/repo:ro" -v "C:/Projetos/wt-develop-130:/app:ro" node:24-bookworm-slim \
#     bash /repo/deploy/servidor/testes/testar-smtp-teste-pilotos.sh
# Precisa de dist/servidor/mailpit-linux-amd64.tar.gz (fora do Git). Sai com 0 só se todas as conferências passarem.
# =============================================================================
set -uo pipefail
[[ -f /.dockerenv && $EUID -eq 0 ]] || { echo "Só dentro do container de teste, como root." >&2; exit 2; }
S=/repo/deploy/servidor
T=/tmp/pilotos-smtp
FALHAS=0
CONTADOR=0
confere() {
  local descricao=$1; shift
  CONTADOR=$((CONTADOR + 1))
  if "$@" >/dev/null 2>&1; then echo "ok $CONTADOR - $descricao"; else echo "FALHOU $CONTADOR - $descricao"; FALHAS=$((FALHAS + 1)); fi
}
nao() { ! "$@"; }

echo "# preparando o container"
apt-get update -qq >/dev/null 2>&1 && apt-get install -y -qq --no-install-recommends openssl >/dev/null 2>&1 \
  || { echo "Não consegui instalar o openssl no container." >&2; exit 2; }
[[ -s /repo/dist/servidor/mailpit-linux-amd64.tar.gz && -s /app/src/server/adapters/email/smtp-transport.js ]] \
  || { echo "Falta dist/servidor/mailpit-linux-amd64.tar.gz ou o código em /app." >&2; exit 2; }

# ---- Dublê do systemctl ----
cat > /usr/local/bin/systemctl <<'EOF'
#!/usr/bin/env bash
echo "systemctl $*" >> /tmp/systemctl.log
pid_de() { cat "/tmp/$1.pid" 2>/dev/null; }
vivo() { local p; p=$(pid_de "$1"); [[ -n "$p" ]] && kill -0 "$p" 2>/dev/null; }
sobe() {
  case "$1" in
    mailpit-pilotos)
      cmd=$(sed -n '/^ExecStart=/,/[^\\]$/p' /etc/systemd/system/mailpit-pilotos.service | sed 's/^ExecStart=//; s/\\$//' | tr '\n' ' ')
      runuser -u mailpit-pilotos -- bash -c "exec $cmd" >/tmp/mailpit.out 2>&1 &
      echo $! > /tmp/mailpit-pilotos.pid ;;
    peopleflow-pilotos)
      echo "$(date +%s%N)" >> /tmp/reinicios-pilotos.log
      node -e "require('http').createServer((q,r)=>{r.statusCode=q.url==='/health/live'?200:404;r.end()}).listen(5091,'127.0.0.1')" &
      echo $! > /tmp/peopleflow-pilotos.pid ;;
  esac
}
case "$1" in
  is-active) [[ "$2" == --quiet ]] && shift; vivo "$2" ;;
  restart) if vivo "$2"; then kill "$(pid_de "$2")"; sleep 0.5; fi; sobe "$2" ;;
  daemon-reload|enable) exit 0 ;;
  *) exit 0 ;;
esac
EOF
chmod +x /usr/local/bin/systemctl

# ---- Estado inicial (fictício) ----
mkdir -p /opt/peopleflow /opt/peopleflow-pilotos
cat > /opt/peopleflow/.env <<'EOF'
PF_ENV=homologacao
PF_DB_NAME=pf_homolog
PF_HTTP_PORT=5090
PF_SMTP_HOST=smtp.exemplo.invalid
PF_SMTP_PORT=587
PF_SMTP_SECURITY=starttls
PF_SMTP_USER=remetente@exemplo.invalid
PF_SMTP_PASSWORD=senha-smtp-ficticia
PF_SMTP_FROM="PeopleFlow <remetente@exemplo.invalid>"
EOF
useradd --system --no-create-home --shell /usr/sbin/nologin peopleflow-pilotos
cat > /opt/peopleflow-pilotos/.env <<'EOF'
PF_ENV=homologacao
PF_HTTP_PORT=5091
PF_DB_NAME=pf_homolog_pilotos
PF_DB_PASSWORD=senha-banco-ficticia-pilotos
PF_SMTP_HOST=
PF_SMTP_PORT=
PF_SMTP_SECURITY=
PF_SMTP_USER=
PF_SMTP_PASSWORD=
PF_SMTP_FROM=
EOF
chown peopleflow-pilotos:peopleflow-pilotos /opt/peopleflow-pilotos/.env && chmod 0600 /opt/peopleflow-pilotos/.env
ln -s /app /opt/peopleflow-pilotos/app
mkdir -p $T && cp $S/smtp-teste-pilotos.sh $S/mailpit-pilotos.service /repo/dist/servidor/mailpit-linux-amd64.tar.gz $T/
systemctl restart peopleflow-pilotos   # os pilotos "no ar" antes (como no CT101)
: > /tmp/reinicios-pilotos.log
SOMA_HOMOLOG=$(sha256sum /opt/peopleflow/.env | cut -d' ' -f1)
E=/opt/peopleflow-pilotos/.env

echo "# recusas (nada muda)"
mkdir -p /tmp/ruim && cp $T/* /tmp/ruim/ && printf 'x' >> /tmp/ruim/mailpit-linux-amd64.tar.gz
bash /tmp/ruim/smtp-teste-pilotos.sh > /tmp/saida-ruim.txt 2>&1; rc=$?
confere "binário com sha256 diferente: PARA (sai 1)" test $rc -eq 1
confere "binário com sha256 diferente: avisa" grep -q "sha256 diferente" /tmp/saida-ruim.txt
confere "binário com sha256 diferente: não cria usuário" nao id mailpit-pilotos
cp /opt/peopleflow/.env /tmp/homolog.env && sed -i 's/^PF_SMTP_PORT=587$/PF_SMTP_PORT=1026/' /opt/peopleflow/.env
bash $T/smtp-teste-pilotos.sh > /tmp/saida-isolamento.txt 2>&1; rc=$?
cp /tmp/homolog.env /opt/peopleflow/.env
confere "homologação apontando para o SMTP de teste: PARA (sai 1)" test $rc -eq 1
confere "homologação apontando para o SMTP de teste: avisa" grep -q "homologação aponta para o SMTP de teste" /tmp/saida-isolamento.txt
confere "homologação apontando para o SMTP de teste: .env dos pilotos intacto" grep -qx PF_SMTP_HOST= $E

echo "# primeira rodada"
bash $T/smtp-teste-pilotos.sh > /tmp/saida1.txt 2>&1; rc=$?
cat /tmp/saida1.txt | sed 's/^/    | /'
confere "primeira rodada: sai 0" test $rc -eq 0
confere "binário instalado e é o v1.21.8" bash -c "/opt/mailpit-pilotos/mailpit version | grep -q v1.21.8"
confere ".env: os 6 PF_SMTP_* apontam para o Mailpit (uma linha cada)" bash -c "
  grep -qx PF_SMTP_HOST=127.0.0.1 $E && grep -qx PF_SMTP_PORT=1026 $E && grep -qx PF_SMTP_SECURITY=starttls $E &&
  grep -qx PF_SMTP_USER= $E && grep -qx PF_SMTP_PASSWORD= $E &&
  grep -qx 'PF_SMTP_FROM=\"PeopleFlow pilotos (teste) <peopleflow-pilotos@teste.invalid>\"' $E &&
  [[ \$(grep -c '^PF_SMTP_' $E) -eq 6 ]]"
confere ".env: o resto ficou como estava" bash -c "grep -qx PF_DB_NAME=pf_homolog_pilotos $E && grep -qx PF_DB_PASSWORD=senha-banco-ficticia-pilotos $E"
confere ".env: dono peopleflow-pilotos, 0600" bash -c "[[ \$(stat -c %U:%a $E) == peopleflow-pilotos:600 ]]"
confere "cópia do .env de antes, 0600" bash -c "c=\$(ls /opt/peopleflow-pilotos/.env.antes-smtp-teste-*); [[ \$(stat -c %a \$c) == 600 ]] && grep -qx PF_SMTP_HOST= \$c"
# A configuração real do PeopleFlow (loadConfig) lendo o .env novo, com o mínimo fictício que a homologação exige.
cat > /tmp/cfg-extra.env <<'EOF2'
PF_PUBLIC_ORIGIN=https://pilotos.exemplo.invalid
PF_JWT_SECRET=segredo-jwt-ficticio-so-para-o-teste-do-container-0123456789
PF_DB_HOST=127.0.0.1
PF_DB_PORT=3306
PF_DB_USER=pf_app_pilotos
PF_CC_SOURCE=simulador
EOF2
confere "a configuração do PeopleFlow aceita o .env novo (homologação, starttls, 127.0.0.1:1026)" bash -c "cat $E /tmp/cfg-extra.env > /tmp/cfg.env && cd /app && node --env-file=/tmp/cfg.env --input-type=module -e \"
  const { loadConfig } = await import('/app/src/server/config.js'); const c = loadConfig(process.env);
  process.exit(c.smtp && c.smtp.security === 'starttls' && c.smtp.host === '127.0.0.1' && c.smtp.port === 1026 && c.smtp.user === null ? 0 : 1)\""
confere ".env da homologação não mudou" bash -c "[[ \$(sha256sum /opt/peopleflow/.env | cut -d' ' -f1) == $SOMA_HOMOLOG ]]"
confere "chave da autoridade: root, 0600" bash -c "[[ \$(stat -c %U:%a /etc/mailpit-pilotos/ca.key) == root:600 ]]"
confere "chave do SMTP: root:mailpit-pilotos, 0640" bash -c "[[ \$(stat -c %U:%G:%a /etc/mailpit-pilotos/smtp.key) == root:mailpit-pilotos:640 ]]"
confere "certificado do SMTP para 127.0.0.1 e assinado pela autoridade" bash -c "
  openssl x509 -in /etc/mailpit-pilotos/smtp.crt -noout -ext subjectAltName | grep -q 'IP Address:127.0.0.1' &&
  openssl verify -CAfile /etc/mailpit-pilotos/ca.crt /etc/mailpit-pilotos/smtp.crt"
confere "o usuário dos pilotos lê a autoridade" runuser -u peopleflow-pilotos -- test -r /etc/mailpit-pilotos/ca.crt
confere "o usuário dos pilotos NÃO lê as chaves" bash -c "! runuser -u peopleflow-pilotos -- cat /etc/mailpit-pilotos/smtp.key && ! runuser -u peopleflow-pilotos -- cat /etc/mailpit-pilotos/ca.key"
confere "drop-in dos pilotos com NODE_EXTRA_CA_CERTS" grep -qx "Environment=NODE_EXTRA_CA_CERTS=/etc/mailpit-pilotos/ca.crt" /etc/systemd/system/peopleflow-pilotos.service.d/smtp-teste.conf
confere "Mailpit escuta só em 127.0.0.1 (1026 e 8026), nunca em todas as interfaces" bash -c "
  grep -qi '0100007F:0402 00000000:0000 0A' /proc/net/tcp && grep -qi '0100007F:1F5A 00000000:0000 0A' /proc/net/tcp &&
  ! grep -qi '00000000:0402 00000000:0000 0A' /proc/net/tcp && ! grep -qi '00000000:1F5A 00000000:0000 0A' /proc/net/tcp &&
  ! grep -qi ':0402 00000000000000000000000000000000:0000 0A' /proc/net/tcp6"
confere "unidade sem nenhuma opção de relay (não entrega para fora) e só com localhost" bash -c "
  ! grep -qi relay <(grep -v '^#' /etc/systemd/system/mailpit-pilotos.service) &&
  grep -qx 'IPAddressDeny=any' /etc/systemd/system/mailpit-pilotos.service && grep -qx 'IPAddressAllow=localhost' /etc/systemd/system/mailpit-pilotos.service"
confere "pilotos reiniciados uma vez" bash -c "[[ \$(wc -l < /tmp/reinicios-pilotos.log) -eq 1 ]]"
confere "e-mail de conferência capturado na caixa" grep -q "E-mail de conferência capturado" /tmp/saida1.txt

echo "# o transporte do PeopleFlow contra o Mailpit"
envia() { # $1 = autoridade (vazio = nenhuma)
  runuser -u peopleflow-pilotos -- env ${1:+NODE_EXTRA_CA_CERTS=$1} node --input-type=module -e "
    const { createSmtpTransport } = await import('/opt/peopleflow-pilotos/app/src/server/adapters/email/smtp-transport.js');
    const t = createSmtpTransport({ host: '127.0.0.1', port: 1026, security: 'starttls', user: null, password: null });
    try { await t.send({ from: 'PeopleFlow pilotos (teste) <peopleflow-pilotos@teste.invalid>', to: 'fulano.ficticio@exemplo.invalid', subject: 'Acesso ficticio $2', text: 'x' }); } finally { t.close(); }"
}
conta() { sleep 1; node -e "fetch('http://127.0.0.1:8026/api/v1/search?query='+encodeURIComponent('subject:\"Acesso ficticio $1\"')).then(r=>r.json()).then(j=>console.log(j.messages_count))"; }
export -f conta
confere "com a autoridade: o e-mail é aceito" envia /etc/mailpit-pilotos/ca.crt A
confere "e aparece na caixa (API da 8026)" bash -c "[[ \$(conta A) == 1 ]]"
confere "sem a autoridade: o PeopleFlow recusa o certificado (não envia)" nao envia "" B
confere "e nada chega" bash -c "[[ \$(conta B) == 0 ]]"
confere "SMTP sem STARTTLS é recusado pelo Mailpit" bash -c "node -e \"
  const s=require('net').connect(1026,'127.0.0.1');let b='';let passo=0;
  s.on('data',d=>{b+=d; if(passo===0&&/^220/m.test(b)){passo=1;s.write('EHLO x\r\n')} else if(passo===1&&/^250 /m.test(b)){passo=2;b='';s.write('MAIL FROM:<a@b.invalid>\r\n')} else if(passo===2&&/\r\n\$/.test(b)){process.exit(/^530/.test(b)?0:1)}});
  setTimeout(()=>process.exit(1),5000)\""

echo "# segunda rodada (nada a fazer)"
bash $T/smtp-teste-pilotos.sh > /tmp/saida2.txt 2>&1; rc=$?
confere "segunda rodada: sai 0" test $rc -eq 0
confere "segunda rodada: .env já apontava (sem nova cópia)" bash -c "grep -q 'já aponta para o SMTP de teste' /tmp/saida2.txt && [[ \$(ls /opt/peopleflow-pilotos/.env.antes-smtp-teste-* | wc -l) -eq 1 ]]"
confere "segunda rodada: pilotos NÃO reiniciados" bash -c "[[ \$(wc -l < /tmp/reinicios-pilotos.log) -eq 1 ]]"
confere "segunda rodada: certificados mantidos" grep -q "Certificados já existiam" /tmp/saida2.txt

echo "# nada sensível na tela"
confere "nenhuma senha aparece na saída" bash -c "! grep -qF -e senha-banco-ficticia-pilotos -e senha-smtp-ficticia -e 'PRIVATE KEY' /tmp/saida1.txt /tmp/saida2.txt"

echo
echo "$CONTADOR conferências, $FALHAS falha(s)."
[[ $FALHAS -eq 0 ]]
