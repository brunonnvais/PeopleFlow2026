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
