// NSI-237 — Carga da massa fictícia dos pilotos (scripts/carga-pilotos-onda2.js): só a instância dos pilotos, argumentos,
// planilha só com CPFs da faixa fictícia e o plano dos pedidos do roteiro da Meire (férias da F-0001 sem marcação no AEJ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertFictitiousBalances, parseArgs, pilotOrigin } from '../../scripts/carga-pilotos-onda2.js';
import { pilotAej, pilotRequests } from '../../scripts/gerar-kit-pilotos-onda2.js';

test('CARGA-TC-001 só a instância dos pilotos (HTTPS, sem porta) ou a máquina local; homologação de dado real e 8443 recusados', () => {
  assert.equal(pilotOrigin('https://peopleflow-teste.serbom.com.br/'), 'https://peopleflow-teste.serbom.com.br');
  assert.equal(pilotOrigin('http://127.0.0.1:5180'), 'http://127.0.0.1:5180');
  for (const address of [
    'http://peopleflow-teste.serbom.com.br',
    'https://peopleflow-teste.serbom.com.br:8443',
    'https://peopleflow-hmg.serbom.com.br',
    'https://10.0.0.5:5090',
    'nada',
  ]) {
    assert.throws(() => pilotOrigin(address), /pilotos/, address);
  }
});

test('CARGA-TC-002 argumentos: etapa conhecida, mês AAAA-MM, pessoa fictícia na etapa dos gestores; sem --enviar é só prévia', () => {
  const base = ['--endereco', 'https://peopleflow-teste.serbom.com.br', '--usuario', 'apoio.rh'];
  const options = parseArgs([...base, '--etapa', 'saldos']);
  assert.deepEqual([options.stage, options.month, options.send], ['saldos', '2026-12', false]);
  assert.equal(parseArgs([...base, '--etapa', 'ponto', '--enviar']).send, true);
  assert.throws(() => parseArgs([...base, '--etapa', 'banco']), /etapa/);
  assert.throws(() => parseArgs([...base, '--etapa', 'saldos', '--mes', '2026-13']), /AAAA-MM/);
  assert.throws(() => parseArgs([...base, '--etapa', 'pedidos-gestores']), /Pessoa Fictícia/);
  assert.throws(() => parseArgs([...base, '--etapa', 'pedidos-gestores', '--pessoa', 'Fulano']), /Pessoa Fictícia/);
  assert.equal(parseArgs([...base, '--etapa', 'pedidos-gestores', '--pessoa', 'Pessoa Fictícia 012']).person, 'Pessoa Fictícia 012');
  assert.throws(() => parseArgs(['--usuario', 'x', '--etapa', 'saldos']), /endereco/);
  assert.throws(() => parseArgs([...base, '--etapa', 'saldos', '--senha', 'x']), /desconhecida/); // senha nunca por argumento
});

test('CARGA-TC-003 a planilha de saldos só sai com CPFs da faixa fictícia dos pilotos', () => {
  assert.equal(assertFictitiousBalances('CPF;Empresa\r\n00007000019;FIC-01\r\n00007000027;FIC-01\r\n'), 2);
  assert.throws(() => assertFictitiousBalances('CPF;Empresa\r\n00007000019;FIC-01\r\n12345678909;FIC-01\r\n'), /fora da faixa/);
  assert.throws(() => assertFictitiousBalances('CPF;Empresa\r\n'), /fora da faixa/);
});

test('CARGA-TC-004 pedidos do roteiro da Meire: férias da F-0001 em dias úteis do mês, sem marcação no AEJ nesses dias; folga da F-0002 depois', () => {
  const plan = pilotRequests('2026-12');
  assert.deepEqual([plan.vacation.registration, plan.vacation.from, plan.vacation.to], ['F-0001', '2026-12-08', '2026-12-14']);
  assert.deepEqual([plan.dayOff.registration, plan.dayOff.from], ['F-0002', '2026-12-17']);
  const aej = pilotAej('2026-12');
  // registro 05: 05|vínculo|data e hora|…
  const days = (bond) =>
    new Set(
      aej
        .split(/\r?\n/)
        .filter((line) => line.startsWith(`05|${bond}|`))
        .map((line) => line.split('|')[2].slice(0, 10)),
    );
  const first = days('1');
  for (const day of ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14']) assert.ok(!first.has(day), day);
  assert.ok(first.has('2026-12-07') && first.has('2026-12-15'));
});
