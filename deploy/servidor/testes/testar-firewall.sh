#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — teste do firewall-ct101.sh com ufw e iptables DE VERDADE, em containers descartáveis numa rede Docker própria.
# Roda no computador do Bruno (Git Bash), nunca no CT101. Dublês só para o systemd-run/systemctl da trava (no container não
# há systemd): o dublê agenda o "desfazer" com sleep, e o "systemctl stop" o cancela.
#   rede 192.168.237.0/24:  .10 servidor (ufw) · .20 "proxy do Henrique" · .40 "Bruno na VPN" (faixa SSH .32/28) · .60 "outra máquina"
# Rodar na raiz do repositório:  bash deploy/servidor/testes/testar-firewall.sh
# =============================================================================
set -uo pipefail
export MSYS_NO_PATHCONV=1
IMG=node:24-bookworm-slim
REDE=pf-fw-teste
PREFIXO=pf-fw-teste
REPO=$(pwd -W 2>/dev/null || pwd)
FALHAS=0; N=0
confere() {
  local d=$1 saida; shift; N=$((N + 1))
  if saida=$("$@" 2>&1); then echo "ok $N - $d"; else echo "FALHOU $N - $d"; FALHAS=$((FALHAS + 1)); tail -6 <<< "$saida" | sed "s/^/    | /"; fi
}
nao() { ! "$@"; }
srv() { docker exec $PREFIXO-servidor "$@"; }
de() { local quem=$1; shift; docker exec $PREFIXO-$quem node /repo/deploy/servidor/testes/rede.mjs tentar 192.168.237.10 "$1"; }
ufw_ativo() { grep -q '^Status: active' <<< "$(srv ufw status)"; }
limpar() { docker rm -f $PREFIXO-servidor $PREFIXO-proxy $PREFIXO-vpn $PREFIXO-outra >/dev/null 2>&1; docker network rm $REDE >/dev/null 2>&1; }
# Só o que este teste cria (nome com o prefixo pf-fw-teste).
limpar; trap limpar EXIT

echo "# preparando a rede e os containers"
docker network create --subnet 192.168.237.0/24 $REDE >/dev/null || { echo "Não consegui criar a rede de teste." >&2; exit 2; }
docker run -d --name $PREFIXO-servidor --network $REDE --ip 192.168.237.10 --cap-add NET_ADMIN -v "$REPO:/repo:ro" $IMG sleep 600 >/dev/null
for par in proxy:20 vpn:40 outra:60; do
  docker run -d --name $PREFIXO-${par%%:*} --network $REDE --ip 192.168.237.${par##*:} -v "$REPO:/repo:ro" $IMG sleep 600 >/dev/null
done
srv bash -c 'apt-get update -qq >/dev/null 2>&1 && apt-get install -y -qq --no-install-recommends ufw iptables iproute2 curl >/dev/null 2>&1' \
  || { echo "Não consegui instalar o ufw no container." >&2; exit 2; }
srv bash -c 'cat > /usr/local/bin/systemd-run <<"EOF"
#!/usr/bin/env bash
# dublê: --unit=U --on-active=Ns <comando> → setsid (sleep N; comando) em segundo plano
unit=""; atraso=0
while [[ "$1" == --* ]]; do case "$1" in --unit=*) unit=${1#--unit=} ;; --on-active=*) atraso=${1#--on-active=}; atraso=${atraso%s} ;; esac; shift; done
setsid bash -c "sleep $atraso; $*" > /tmp/dublê-$unit.log 2>&1 < /dev/null &
echo $! > /run/dublê-$unit.pid
EOF
cat > /usr/local/bin/systemctl <<"EOF"
#!/usr/bin/env bash
args=("$@"); [[ "${args[0]}" == show ]] && { echo "(dublê)"; exit 0; }
alvo=""; for a in "$@"; do [[ "$a" == *.timer ]] && alvo=${a%.timer}; done
pid=$(cat /run/dublê-$alvo.pid 2>/dev/null)
case "$1" in
  is-active) [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null && ps -o cmd= -p "$pid" | grep -q sleep ;;
  stop) [[ -n "$pid" ]] && kill -- -"$pid" 2>/dev/null; rm -f /run/dublê-$alvo.pid; true ;;
  *) exit 0 ;;
esac
EOF
chmod 755 /usr/local/bin/systemd-run /usr/local/bin/systemctl
apt-get install -y -qq --no-install-recommends procps >/dev/null 2>&1
mkdir -p /opt/peopleflow /tmp/firewall && cp /repo/deploy/servidor/firewall-ct101.sh /tmp/firewall/'
docker exec -d $PREFIXO-servidor node /repo/deploy/servidor/testes/rede.mjs servir
sleep 2
# Estado de "hoje": ufw desligado, com uma regra antiga guardada (tem de voltar igual).
srv ufw allow 8080/tcp >/dev/null
HOJE=$(srv sha256sum /etc/ufw/user.rules)
A="bash /tmp/firewall/firewall-ct101.sh"

echo "# 1. hoje (ufw desligado): tudo entra"
confere "ufw desligado" nao ufw_ativo
confere "outra máquina chega na 5090" de outra 5090

echo "# 2. argumentos"
confere "sem --proxy: recusado" nao srv $A ativar --ssh 192.168.237.32/28
confere "faixa inválida: recusada" nao srv $A ativar --proxy 192.168.237.20 --ssh 192.168.237.32
confere "prazo fora de 5..1800: recusado" nao srv $A ativar --proxy 192.168.237.20 --ssh 192.168.237.32/28 --prazo 2
confere "nada mudou" nao ufw_ativo

echo "# 3. sessão SSH aberta de fora da faixa: recusa ligar"
docker exec -d $PREFIXO-outra node /repo/deploy/servidor/testes/rede.mjs sessao 192.168.237.10 /tmp/fora.log 5
sleep 2
confere "recusado (sessão de .60 fora de .32/28)" bash -c "docker exec $PREFIXO-servidor $A ativar --proxy 192.168.237.20 --ssh 192.168.237.32/28 2>&1 | grep -q 'PARADO: há uma sessão SSH vinda de 192.168.237.60'"
confere "ufw continua desligado" nao ufw_ativo
sleep 5 # a sessão de fora fecha sozinha

echo "# 4. ativar com trava de 30 s, SEM confirmar"
docker exec -d $PREFIXO-vpn node /repo/deploy/servidor/testes/rede.mjs sessao 192.168.237.10 /tmp/sessao.log
sleep 2
ATIVOU=$(date +%s)
confere "ativou" srv $A ativar --proxy 192.168.237.20 --ssh 192.168.237.32/28 --prazo 30
confere "ufw ligado" ufw_ativo
confere "proxy chega na 5090" de proxy 5090
confere "proxy chega na 5091" de proxy 5091
confere "proxy NÃO chega no SSH" nao de proxy 22
confere "VPN abre conexão NOVA no SSH" de vpn 22
confere "VPN NÃO chega na 5090 direto" nao de vpn 5090
confere "outra máquina NÃO chega no SSH" nao de outra 22
confere "outra máquina NÃO chega na 5090" nao de outra 5090
confere "outra máquina NÃO chega na 5091" nao de outra 5091
sleep 1
confere "a sessão aberta antes continua respondendo depois de ligar" bash -c "docker exec $PREFIXO-vpn awk '\$1 > $ATIVOU + 2' /tmp/sessao.log | grep -q pong"
confere "as conferências acima couberam dentro da trava (ainda ligado)" ufw_ativo
echo "  (esperando a trava de 30 s...)"; sleep $(( ATIVOU + 34 - $(date +%s) ))
confere "sem confirmar: a trava desligou o ufw" nao ufw_ativo
confere "e a regra antiga voltou igual (user.rules)" bash -c "[[ \"\$(docker exec $PREFIXO-servidor sha256sum /etc/ufw/user.rules)\" == '$HOJE' ]]"
confere "outra máquina volta a chegar na 5090" de outra 5090
confere "a sessão aberta continuou viva o tempo todo" bash -c "docker exec $PREFIXO-vpn awk '\$1 > $ATIVOU + 30' /tmp/sessao.log | grep -q pong"

echo "# 5. ativar de novo e CONFIRMAR"
CONFIRMA=$(date +%s)
confere "ativou" srv $A ativar --proxy 192.168.237.20 --ssh 192.168.237.32/28 --prazo 30
confere "confirmar (de uma conexão nova) cancela a trava" bash -c "docker exec $PREFIXO-servidor bash /opt/peopleflow/firewall-ct101.sh confirmar | grep -q CONFIRMADO"
echo "  (passando do prazo...)"; sleep $(( CONFIRMA + 34 - $(date +%s) ))
confere "depois do prazo, continua ligado" ufw_ativo
confere "situação: nada agendado" bash -c "docker exec $PREFIXO-servidor bash /opt/peopleflow/firewall-ct101.sh situacao | grep -q 'Trava: nada agendado'"
confere "confirmar de novo: recusado (nada a cancelar)" nao srv bash /opt/peopleflow/firewall-ct101.sh confirmar
confere "ativar com ele já ligado: recusado" nao srv $A ativar --proxy 192.168.237.20 --ssh 192.168.237.32/28

echo "# 6. desfazer à mão"
confere "desfez" srv bash /opt/peopleflow/firewall-ct101.sh desfazer
confere "ufw desligado" nao ufw_ativo
confere "regra antiga igual à de hoje" bash -c "[[ \"\$(docker exec $PREFIXO-servidor sha256sum /etc/ufw/user.rules)\" == '$HOJE' ]]"

echo
if (( FALHAS == 0 )); then echo "TUDO CERTO: $N conferências."; exit 0; fi
echo "FALHARAM $FALHAS de $N conferências." >&2; exit 1
