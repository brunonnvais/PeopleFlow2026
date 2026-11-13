// 1.1-backup-duplicado — o agendador da cópia de segurança do pacote do TI (deploy/pacote-ti/backup/copia-seguranca.sh) faz
// UMA cópia por dia, na hora certa, mesmo quando o sleep acorda uns segundos antes (o relógio do container é ajustado enquanto
// ele dorme). Desde 05/11 saíam duas cópias por noite (01:59:5x e 02:00:00). O script é carregado só com as funções
// (PF_BACKUP_SO_FUNCOES=sim): nada de banco, segredos nem pasta de cópias; o relógio e o sleep são simulados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../deploy/pacote-ti/backup/copia-seguranca.sh', import.meta.url)).replaceAll('\\', '/');

/** Roda um trecho de bash com as funções do script carregadas. As datas usam o mesmo `date` do script. */
const bash = (body, env = {}) =>
  execFileSync('bash', ['-c', `set -euo pipefail\nPF_BACKUP_SO_FUNCOES=sim . "${SCRIPT}"\n${body}`], {
    encoding: 'utf8',
    env: { ...process.env, PF_BACKUP_HORA: '', PF_BACKUP_DIAS: '', ...env },
  }).trim();

/** Agendador com relógio simulado: cada sleep acorda `early` segundos ANTES do pedido; para após `copies` cópias. */
const simulate = ({ start, early = 5, copies = 3, copySeconds = 2 }) =>
  bash(
    `T=$(date -d "${start}" +%s)
clock() { echo "$T"; }
pause() { if [ "$1" -gt ${early} ]; then T=$((T + $1 - ${early})); else T=$((T + $1)); fi; }
made=0
copy_now() { date -d "@$T" '+%F %T'; made=$((made + 1)); T=$((T + ${copySeconds})); [ "$made" -ge ${copies} ] && exit 0; return 0; }
schedule_loop`,
  ).split('\n');

test('BK-TC-001 o sleep acorda 5 s antes: uma cópia por noite, sempre às 02:00:00 ou depois — nunca às 01:59:5x + 02:00:00', () => {
  assert.deepEqual(simulate({ start: '2026-11-11 10:57' }), ['2026-11-12 02:00:00', '2026-11-13 02:00:00', '2026-11-14 02:00:00']);
});

test('BK-TC-002 relógio exato e acordando 1 h antes: as mesmas três cópias, uma por dia', () => {
  const expected = ['2026-11-12 02:00:00', '2026-11-13 02:00:00', '2026-11-14 02:00:00'];
  assert.deepEqual(simulate({ start: '2026-11-11 10:57', early: 0 }), expected);
  assert.deepEqual(simulate({ start: '2026-11-11 10:57', early: 3600 }), expected);
});

test('BK-TC-003 subir logo antes da hora copia na mesma noite; subir logo depois espera o dia seguinte (como antes)', () => {
  assert.deepEqual(simulate({ start: '2026-11-12 01:59:50', copies: 1 }), ['2026-11-12 02:00:00']);
  assert.deepEqual(simulate({ start: '2026-11-12 02:00:01', copies: 1 }), ['2026-11-13 02:00:00']);
});

test('BK-TC-004 cópia demorada (2 h) não pula nem repete o dia seguinte', () => {
  assert.deepEqual(simulate({ start: '2026-11-11 10:57', copySeconds: 7200 }), [
    '2026-11-12 02:00:00',
    '2026-11-13 02:00:00',
    '2026-11-14 02:00:00',
  ]);
});

test('BK-TC-005 next_after: o próximo PF_BACKUP_HORA estritamente depois do instante, virando mês e ano', () => {
  const nextOf = (when, hour = '') => bash(`date -d "@$(next_after "$(date -d "${when}" +%s)")" '+%F %T'`, { PF_BACKUP_HORA: hour });
  assert.equal(nextOf('2026-11-12 01:59:55'), '2026-11-12 02:00:00');
  assert.equal(nextOf('2026-11-12 02:00:00'), '2026-11-13 02:00:00');
  assert.equal(nextOf('2026-11-30 23:00:00'), '2026-12-01 02:00:00');
  assert.equal(nextOf('2026-12-31 02:00:00'), '2027-01-01 02:00:00');
  assert.equal(nextOf('2026-11-12 23:29:59', '23:30'), '2026-11-12 23:30:00');
  assert.equal(nextOf('2026-11-12 23:30:00', '23:30'), '2026-11-13 23:30:00');
});

// 1.2.2 (revisão de 07/11, item 2.8): cifra autenticada (HMAC-SHA256 do arquivo cifrado) e o alerta por arquivo. Pasta e
// chave temporárias, mysqldump simulado (texto fictício): nada de banco nem dos segredos reais.
const withCopies = (body) =>
  bash(`DIR=$(mktemp -d)
DIR=$(cygpath -m "$DIR" 2>/dev/null || echo "$DIR") # Windows (Git Bash): o openssl nativo não lê /tmp/… dentro de "file:"
KEY="$DIR/chave-teste"
head -c 48 /dev/urandom | base64 > "$KEY"
trap 'rm -rf "$DIR"' EXIT
mysqldump() { echo "-- cópia fictícia de teste"; }
${body}`);

test('BK-TC-006 cópia boa: arquivo cifrado + .hmac que confere; ULTIMA-COPIA-OK.txt com o nome; a cópia decifra de volta', () => {
  const out = withCopies(`copy_now > /dev/null
f=$(ls "$DIR"/pf_homolog-*.sql.gz.enc)
echo "hmac=$(wc -c < "$f.hmac" | tr -d ' ')"
grep -q "$(basename "$f")" "$DIR/ULTIMA-COPIA-OK.txt" && echo ok-arquivo
[ ! -e "$DIR/ULTIMA-COPIA-FALHOU.txt" ] && echo sem-falha
verify_copy "$f"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$KEY" -in "$f" | gunzip`);
  const lines = out.split('\n');
  assert.equal(lines[0], 'hmac=65', '64 hex + fim de linha');
  assert.deepEqual(lines.slice(1, 3), ['ok-arquivo', 'sem-falha']);
  assert.match(lines[3], /^CÓPIA CONFERIDA: pf_homolog-\d{8}-\d{6}\.sql\.gz\.enc \(HMAC confere\)\.$/);
  assert.equal(lines[4], '-- cópia fictícia de teste');
});

test('BK-TC-007 um byte alterado, o .hmac apagado ou o .hmac de outra cópia: recusada (2) antes de decifrar', () => {
  const out = withCopies(`copy_now > /dev/null
f=$(ls "$DIR"/pf_homolog-*.sql.gz.enc)
cp "$f" "$DIR/original"; cp "$f.hmac" "$DIR/original.hmac"
printf 'X' | dd of="$f" bs=1 seek=40 conv=notrunc 2>/dev/null
verify_copy "$f" || echo "codigo=$?"
cp "$DIR/original" "$f"; rm "$f.hmac"
verify_copy "$f" || echo "codigo=$?"
echo 0000 > "$f.hmac"
verify_copy "$f" || echo "codigo=$?"
cp "$DIR/original.hmac" "$f.hmac"
verify_copy "$f" > /dev/null && echo "restaurado-confere"`);
  const lines = out.split('\n');
  assert.match(lines[0], /^CÓPIA RECUSADA: o HMAC de .* não confere/);
  assert.equal(lines[1], 'codigo=2');
  assert.match(lines[2], /^CÓPIA SEM CONFERÊNCIA: .* não tem o arquivo \.hmac/);
  assert.equal(lines[3], 'codigo=2');
  assert.match(lines[4], /^CÓPIA RECUSADA/);
  assert.equal(lines[5], 'codigo=2');
  assert.equal(lines[6], 'restaurado-confere');
});

test('BK-TC-008 cópia que falha: nenhum arquivo novo, ULTIMA-COPIA-FALHOU.txt para o monitoramento; a próxima boa apaga o aviso e atualiza o OK', () => {
  const out = withCopies(`mysqldump() { return 1; }
copy_now > /dev/null 2>&1 || echo "falhou=$?"
ls "$DIR" | grep -c 'pf_homolog-' || true
grep -c 'FALHA na cópia de segurança' "$DIR/ULTIMA-COPIA-FALHOU.txt"
[ ! -e "$DIR/ULTIMA-COPIA-OK.txt" ] && echo sem-ok
mysqldump() { echo "-- cópia fictícia de teste"; }
copy_now > /dev/null
[ ! -e "$DIR/ULTIMA-COPIA-FALHOU.txt" ] && echo aviso-apagado
[ -s "$DIR/ULTIMA-COPIA-OK.txt" ] && echo ok-gravado`);
  assert.deepEqual(out.split('\n'), ['falhou=1', '0', '1', 'sem-ok', 'aviso-apagado', 'ok-gravado']);
});

test('BK-TC-009 a chave do HMAC é derivada (nunca a própria chave da cópia) e muda com ela', () => {
  const out = withCopies(`a=$(mac_key)
[ "$a" != "$(sha256sum < "$KEY" | cut -d' ' -f1)" ] && echo derivada
grep -qF "$a" "$KEY" || echo fora-da-chave
head -c 48 /dev/urandom | base64 > "$KEY"
[ "$a" != "$(mac_key)" ] && echo muda
echo "\${#a}"`);
  assert.deepEqual(out.split('\n'), ['derivada', 'fora-da-chave', 'muda', '64']);
});
