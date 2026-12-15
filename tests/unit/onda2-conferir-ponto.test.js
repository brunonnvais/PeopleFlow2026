// Onda 2 / AEJ3 — o script de conferência do layout imprime só totais e códigos: nunca CPF, CNPJ, REP, horário nem hash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conferirPonto } from '../../scripts/conferir-ponto.js';
import { FICT_CNPJ, FICT_CPFS, FICT_REP, buildAej, buildAfd } from '../helpers/punch-files.js';

const punches = [
  { nsr: 1, at: '2027-03-08T07:58:00-0300', cpf: FICT_CPFS[0] },
  { nsr: 2, at: '2027-03-08T12:01:00-0300', cpf: FICT_CPFS[1] },
];

function assertNothingPersonal(output) {
  const text = output.join('\n');
  for (const cpf of FICT_CPFS) assert.ok(!text.includes(cpf), 'CPF na saída');
  assert.ok(!text.includes(FICT_CNPJ) && !text.includes(FICT_REP), 'CNPJ ou REP na saída');
  assert.doesNotMatch(text, /\d{2}:\d{2}:\d{2}|2027-03-08|[0-9a-f]{64}/i);
}

test('CONF-TC-001 AFD fictício: totais, tamanhos e formatos; nada pessoal na saída', () => {
  const output = conferirPonto(Buffer.from(buildAfd({ punches }), 'latin1'));
  assert.equal(output[0], 'Tipo: AFD');
  assert.ok(output.some((line) => line.startsWith('Leitor: marcações lidas 2')));
  assert.ok(output.some((line) => line.startsWith('Erros: 0')));
  assertNothingPersonal(output);
});

test('CONF-TC-002 AFD quebrado: códigos de erro com número de linha, sem a mensagem nem o conteúdo', () => {
  const broken = buildAfd({ punches }).replace(/\r\n(\d{9})7/, '\r\n$1X');
  const output = conferirPonto(Buffer.from(broken, 'latin1'));
  assert.ok(
    output.some((line) => /^ {2}- [a-z-]+: \d+ \(linhas \d+/.test(line)),
    output.join('\n'),
  );
  assertNothingPersonal(output);
});

test('CONF-TC-003 AEJ fictício e arquivo desconhecido', () => {
  const aej = conferirPonto(Buffer.from(buildAej({}), 'latin1'));
  assert.equal(aej[0], 'Tipo: AEJ');
  assertNothingPersonal(aej);
  assert.match(conferirPonto(Buffer.from('qualquer coisa'))[0], /não reconhecido/);
});
