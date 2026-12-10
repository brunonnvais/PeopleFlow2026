// Bruno, 10/12 — comparação AEJ × cadastro (scripts/comparar-aej-cadastro.js): só totais por empresa. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FICT_CPFS, buildAej } from '../helpers/punch-files.js';
import { syntheticCpf } from '../helpers/synthetic.js';
import { readAej } from '../../src/server/core/time-clock/aej-reader.js';
import { UNKNOWN_COMPANY, compareAejWithRegistry, cpfOf } from '../../scripts/lib/aej-cadastro.js';

const [A, B, C] = FICT_CPFS;
const D = syntheticCpf('900000004');

test('AEJC-TC-001 cadastro sem marcação e AEJ sem cadastro, por empresa; a empresa do arquivo vem do cadastro; só contagens', () => {
  const file = readAej(
    buildAej({
      bonds: [
        { id: '1', cpf: A },
        { id: '2', cpf: C },
        { id: '3', cpf: D },
      ],
      punches: [
        { bond: '1', at: '2027-03-08T08:00:00-0300' },
        { bond: '2', at: '2027-03-08T08:00:00-0300' },
      ],
      absences: [{ bond: '3', code: '2', date: '2027-03-09' }],
    }),
  );
  const people = [
    { cpf: A, company: 'FIC-01', active: true },
    { cpf: B, company: 'FIC-01', active: true }, // sem marcação no AEJ
    { cpf: C, company: 'FIC-02', active: true }, // no AEJ da FIC-01, mas é da FIC-02
    { cpf: null, company: 'FIC-01', active: true },
    { cpf: '99999999999', company: 'FIC-02', active: false },
  ];
  const result = compareAejWithRegistry({ files: [{ parsed: file }], people });
  assert.deepEqual(result.registry, [
    { company: 'FIC-01', active: 2, withPunch: 1, withoutPunch: 1 },
    { company: 'FIC-02', active: 1, withPunch: 1, withoutPunch: 0 },
  ]);
  // A e C votam FIC-01 e FIC-02 (empate → ordem alfabética: FIC-01); D (só falta no AEJ) não está no cadastro
  assert.deepEqual(result.aej, [
    { company: 'FIC-01', files: 1, cpfs: 3, noRegistry: 1, otherCompany: 1, bonds: 3, bondsWithoutPunches: 1 },
  ]);
  assert.deepEqual(result.companiesWithoutPunches, []);
  assert.deepEqual(result.ignored, { inactive: 1, invalidCpf: 1 });
  assert.doesNotMatch(JSON.stringify(result), new RegExp([A, B, C, D].join('|')));
});

test('AEJC-TC-002 arquivo sem nenhum CPF do cadastro: empresa não identificada; CPF da planilha sem os zeros à esquerda', () => {
  const file = readAej(buildAej({ bonds: [{ id: '1', cpf: D }], punches: [{ bond: '1', at: '2027-03-08T08:00:00-0300' }] }));
  const result = compareAejWithRegistry({ files: [{ parsed: file }], people: [] });
  assert.deepEqual(result.aej, [
    { company: UNKNOWN_COMPANY, files: 1, cpfs: 1, noRegistry: 1, otherCompany: 0, bonds: 1, bondsWithoutPunches: 0 },
  ]);
  assert.equal(cpfOf('123.456.789-09'), '12345678909');
  assert.equal(cpfOf('1234567890'), '01234567890');
  assert.equal(cpfOf(''), null);
});
