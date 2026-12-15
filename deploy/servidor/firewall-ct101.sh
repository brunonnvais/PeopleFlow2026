#!/usr/bin/env bash
# =============================================================================
# PeopleFlow — liga o firewall (ufw) do CT101 com trava de segurança. Com a senha do deploy (root). PREPARADO EM 15/12/2026,
# NÃO RODADO: o Bruno roda quando confirmar com o Henrique o IP do proxy e a faixa da VPN (docs/pedido-henrique-pilotos.md).
#
# Regras (todo o resto de ENTRADA negado; a saída continua livre: SMTP, Vértice, apt):
#   22/tcp            só da faixa --ssh (hoje a VPN da Lustoza, 20.2.0.0/24: a sessão do Bruno vem de 20.2.0.3)
#   5090/tcp, 5091/tcp só do --proxy (o proxy HTTPS do Henrique; hoje 10.210.0.4)
#   loopback, ICMP e respostas de conexões já abertas: liberados pelas regras padrão do ufw (a sessão atual não cai)
#
# Uso (numa janela separada, com a senha do deploy):
#   1) ssh -t peopleflow-hmg 'sudo bash /tmp/firewall/firewall-ct101.sh ativar --proxy 10.210.0.4 --ssh 20.2.0.0/24'
#   2) em OUTRA janela, dentro de 5 minutos (prova de que uma conexão NOVA ainda entra):
#      ssh -t peopleflow-hmg 'sudo /opt/peopleflow/firewall-ct101.sh confirmar'
#   Sem o passo 2 em 5 minutos, o próprio servidor desfaz tudo: ufw desligado e as regras de antes de volta (como hoje).
#   Depois: sudo /opt/peopleflow/firewall-ct101.sh situacao | desfazer
#
# Trava: ANTES de ligar, agenda (systemd-run, unidade pf-firewall-desfazer) o "desfazer" para daqui a --prazo segundos
# (padrão 300). O "confirmar" cancela o agendamento. Qualquer erro no meio do "ativar" desfaz na hora.
# Recusa ligar se alguma sessão SSH aberta agora vier de fora da faixa --ssh (ela não conseguiria reconectar).
# =============================================================================
set -euo pipefail

INSTALADO=/opt/peopleflow/firewall-ct101.sh
GUARDA=/var/lib/peopleflow-firewall
UNIDADE=pf-firewall-desfazer
PORTAS_APP=(5090 5091)

uso() { echo "Uso: firewall-ct101.sh ativar --proxy <IP> --ssh <faixa CIDR> [--prazo <segundos>] | confirmar | situacao | desfazer" >&2; exit 1; }
ipv4() { [[ "$1" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] \
  && (( 10#${BASH_REMATCH[1]} <= 255 && 10#${BASH_REMATCH[2]} <= 255 && 10#${BASH_REMATCH[3]} <= 255 && 10#${BASH_REMATCH[4]} <= 255 )); }
cidr() { # o ipv4() sobrescreve o BASH_REMATCH: os bits são guardados antes
  [[ "$1" =~ ^([0-9.]+)/([0-9]{1,2})$ ]] || return 1
  local rede=${BASH_REMATCH[1]} bits=$((10#${BASH_REMATCH[2]}))
  ipv4 "$rede" && (( bits >= 8 && bits <= 32 ))
}
num() { local IFS=.; read -r a b c d <<< "$1"; echo $(( (a << 24) + (b << 16) + (c << 8) + d )); }
dentro() { # dentro <ip> <faixa>
  local rede=${2%/*} bits=${2#*/} mascara
  mascara=$(( bits == 0 ? 0 : (0xFFFFFFFF << (32 - bits)) & 0xFFFFFFFF ))
  (( ($(num "$1") & mascara) == ($(num "$rede") & mascara) ))
}
agendado() { systemctl is-active --quiet "$UNIDADE.timer" 2>/dev/null; }

desfazer() {
  echo "== Desfazendo: ufw desligado e as regras de antes de volta =="
  ufw --force disable >/dev/null 2>&1 || true
  if [[ -d "$GUARDA/antes" ]]; then
    cp -a "$GUARDA/antes/." /etc/ufw/
    [[ -f "$GUARDA/antes-default-ufw" ]] && cp -a "$GUARDA/antes-default-ufw" /etc/default/ufw
  fi
  # Se antes estava ligado (não é o caso em 15/12), volta ligado com as regras de antes.
  if [[ "$(cat "$GUARDA/estado-antes" 2>/dev/null)" == ativo ]]; then ufw --force enable >/dev/null; fi
  systemctl stop "$UNIDADE.timer" >/dev/null 2>&1 || true
  echo "desfeito $(date '+%d/%m/%Y %H:%M:%S')" > "$GUARDA/ultimo"
  ufw status | head -1
}

ACAO="${1:-}"; shift || true
case "$ACAO" in
  ativar)
    PROXY=""; SSH_FAIXA=""; PRAZO=300
    while [[ $# -gt 0 ]]; do
      case "$1" in
        --proxy) PROXY="${2:-}"; shift 2 ;;
        --ssh) SSH_FAIXA="${2:-}"; shift 2 ;;
        --prazo) PRAZO="${2:-}"; shift 2 ;;
        *) uso ;;
      esac
    done
    # Argumentos conferidos antes de tudo (e antes do sudo, para o teste conferir sem root).
    ipv4 "$PROXY" || { echo "Informe --proxy com o IP do proxy do Henrique (ex.: 10.210.0.4)." >&2; exit 1; }
    cidr "$SSH_FAIXA" || { echo "Informe --ssh com a faixa de onde se entra por SSH (ex.: 20.2.0.0/24; de /8 a /32)." >&2; exit 1; }
    [[ "$PRAZO" =~ ^[0-9]+$ ]] && (( PRAZO >= 5 && PRAZO <= 1800 )) || { echo "--prazo: de 5 a 1800 segundos." >&2; exit 1; }
    [[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }

    echo "######## 0. Conferências (nada muda se alguma falhar) ########"
    command -v ufw >/dev/null || { echo "PARADO: ufw não instalado. Nada foi feito." >&2; exit 1; }
    command -v systemd-run >/dev/null || { echo "PARADO: sem systemd-run (a trava depende dele). Nada foi feito." >&2; exit 1; }
    iptables -S INPUT >/dev/null 2>&1 || { echo "PARADO: o iptables não funciona neste container. Nada foi feito." >&2; exit 1; }
    if agendado; then echo "PARADO: já há um 'desfazer' agendado (ativação anterior sem confirmar). Rode 'situacao'." >&2; exit 1; fi
    if grep -q '^Status: active' <<< "$(ufw status)"; then echo "PARADO: o ufw já está ligado. Rode 'situacao'." >&2; exit 1; fi
    # Quem está conectado por SSH agora tem de estar dentro da faixa (senão, ao cair, não volta).
    mapfile -t pares < <(ss -Htn state established '( sport = :22 )' | awk '{print $NF}' | sed -E 's/^\[?(::ffff:)?//; s/\]?:[0-9]+$//' | sort -u)
    for par in "${pares[@]}"; do
      [[ -n "$par" ]] || continue
      ipv4 "$par" && dentro "$par" "$SSH_FAIXA" || { echo "PARADO: há uma sessão SSH vinda de $par, fora de $SSH_FAIXA. Nada foi feito." >&2; exit 1; }
    done
    echo "Sessões SSH abertas: ${pares[*]:-nenhuma} (todas dentro de $SSH_FAIXA). Proxy: $PROXY. Prazo da trava: $PRAZO s."

    echo "######## 1. Guardando o estado de hoje ########"
    install -d -m 0700 "$GUARDA"
    rm -rf "$GUARDA/antes"; mkdir -p "$GUARDA/antes"
    cp -a /etc/ufw/. "$GUARDA/antes/"
    cp -a /etc/default/ufw "$GUARDA/antes-default-ufw" 2>/dev/null || true
    echo inativo > "$GUARDA/estado-antes"
    install -m 0755 -o root -g root "$0" "$INSTALADO" 2>/dev/null || true # "confirmar" e "desfazer" pelo caminho fixo
    echo "Regras de hoje guardadas em $GUARDA/antes."

    echo "######## 2. Trava: desfazer agendado para daqui a $PRAZO s ########"
    systemd-run --quiet --collect --unit="$UNIDADE" --on-active="${PRAZO}s" /bin/bash "$INSTALADO" desfazer
    agendado || { echo "PARADO: a trava não ficou agendada. Nada foi ligado." >&2; exit 1; }
    echo "Agendado. Para manter ligado: em OUTRA janela, ssh -t peopleflow-hmg 'sudo $INSTALADO confirmar'"

    # Daqui em diante, qualquer erro desfaz na hora.
    trap 'echo "ERRO no meio da ativação: desfazendo agora." >&2; desfazer' ERR
    echo "######## 3. Regras ########"
    ufw --force reset >/dev/null
    ufw default deny incoming >/dev/null
    ufw default allow outgoing >/dev/null
    ufw allow from "$SSH_FAIXA" to any port 22 proto tcp comment 'SSH (VPN)' >/dev/null
    for porta in "${PORTAS_APP[@]}"; do
      ufw allow from "$PROXY" to any port "$porta" proto tcp comment 'PeopleFlow (proxy HTTPS)' >/dev/null
    done
    echo "######## 4. Ligando ########"
    ufw --force enable >/dev/null
    trap - ERR
    echo "ativado $(date '+%d/%m/%Y %H:%M:%S') proxy=$PROXY ssh=$SSH_FAIXA" > "$GUARDA/ultimo"
    ufw status verbose
    echo
    echo "LIGADO, COM TRAVA. Em até $PRAZO s, numa janela NOVA: ssh -t peopleflow-hmg 'sudo $INSTALADO confirmar'"
    echo "Sem isso, às $(date -d "+$PRAZO seconds" '+%H:%M:%S') o servidor desliga o ufw e volta as regras de hoje."
    ;;

  confirmar)
    [[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }
    grep -q '^Status: active' <<< "$(ufw status)" || { echo "O ufw não está ligado (a trava já desfez?). Nada a confirmar." >&2; exit 1; }
    agendado || { echo "Não há desfazer agendado: nada a cancelar." >&2; exit 1; }
    systemctl stop "$UNIDADE.timer"
    agendado && { echo "NÃO consegui cancelar a trava." >&2; exit 1; }
    echo "confirmado $(date '+%d/%m/%Y %H:%M:%S')" >> "$GUARDA/ultimo"
    echo "CONFIRMADO: trava cancelada, o ufw fica ligado. Esta conexão nova entrou, então o SSH está liberado."
    for porta in "${PORTAS_APP[@]}"; do
      curl -s -o /dev/null -m 5 -w "  127.0.0.1:$porta/health/live %{http_code}\n" "http://127.0.0.1:$porta/health/live" || true
    done
    ;;

  situacao)
    [[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }
    ufw status verbose
    if agendado; then echo "Trava: desfazer AGENDADO ($(systemctl show "$UNIDADE.timer" -p NextElapseUSecRealtime --value 2>/dev/null))."; else echo "Trava: nada agendado."; fi
    cat "$GUARDA/ultimo" 2>/dev/null || true
    ;;

  desfazer)
    [[ $EUID -eq 0 ]] || { echo "Rode com sudo." >&2; exit 1; }
    desfazer
    ;;

  *) uso ;;
esac
