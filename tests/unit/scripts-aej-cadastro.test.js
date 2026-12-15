// Bruno, 10/12 e 11/12 — comparação AEJ × cadastro (scripts/comparar-aej-cadastro.js): só totais por empresa. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FICT_CNPJ, FICT_CPFS, buildAej } from '../helpers/punch-files.js';
import { syntheticCpf } from '../helpers/synthetic.js';
import { readAej } from '../../src/server/core/time-clock/aej-reader.js';
import { NO_DEPARTMENT, UNKNOWN_COMPANY, compareAejWithRegistry, cpfOf, establishmentLabel } from '../../scripts/lib/aej-cadastro.js';

const [A, B, C] = FICT_CPFS;
const D = syntheticCpf('900000004');
const E = syntheticCpf('900000005');
const F = syntheticCpf('900000006');
const G = syntheticCpf('900000007');

test('AEJC-TC-001 sem marcação dividido (no AEJ sem marcação, com 07; fora do AEJ por departamento); empresa pelo estabelecimento; só contagens', () => {
  const file = readAej(
    buildAej({
      bonds: [
        { id: '1', cpf: A },
        { id: '2', cpf: C },
        { id: '3', cpf: D }, // só falta no AEJ; fora do cadastro
        { id: '4', cpf: E }, // no AEJ, sem marcação, com falta apontada
        { id: '5', cpf: F }, // no AEJ, sem marcação, sem 07
      ],
      punches: [
        { bond: '1', at: '2027-03-08T08:00:00-0300' },
        { bond: '2', at: '2027-03-08T08:00:00-0300' },
      ],
      absences: [
        { bond: '3', code: '2', date: '2027-03-09' },
        { bond: '4', code: '2', date: '2027-03-09' },
      ],
    }),
  );
  const people = [
    { cpf: A, company: 'FIC-01', active: true, department: 'Depto Fict 1' },
    { cpf: B, company: 'FIC-01', active: true, department: 'Depto Fict 2' }, // fora do AEJ
    { cpf: C, company: 'FIC-02', active: true, department: 'Depto Fict 1' }, // no AEJ da FIC-01, mas é da FIC-02
    { cpf: E, company: 'FIC-01', active: true, department: null },
    { cpf: F, company: 'FIC-01', active: true, department: 'Depto Fict 1' },
    { cpf: G, company: 'FIC-03', active: true, department: 'Depto Fict 3' }, // empresa sem nenhuma marcação
    { cpf: null, company: 'FIC-01', active: true },
    { cpf: '99999999999', company: 'FIC-02', active: false },
  ];
  const companies = [
    { code: 'FIC-01', name: 'EMPRESA FICTICIA 01', establishment: FICT_CNPJ },
    { code: 'FIC-03', name: 'EMPRESA FICTICIA 03', establishment: null },
  ];
  const result = compareAejWithRegistry({ files: [{ parsed: file }], people, companies });

  const [fic1, fic2, fic3] = result.registry;
  assert.deepEqual(
    { ...fic1, byDepartment: undefined },
    {
      company: 'FIC-01',
      name: 'EMPRESA FICTICIA 01',
      active: 4,
      withPunch: 1,
      withoutPunch: 3,
      inAejNoPunch: 2,
      inAejNoPunchWithAbsence: 1,
      absenceCodes: { 2: 1 },
      notInAej: 1,
      notInAejByDepartment: [{ department: 'Depto Fict 2', count: 1 }],
      exempt: 0,
      exemptNoPunch: 0,
      exemptNoPunchByDepartment: [],
      byDepartment: undefined,
    },
  );
  assert.equal(fic2.withoutPunch, 0);
  assert.deepEqual(result.companiesWithoutPunches, ['FIC-03']);
  assert.equal(fic3.name, 'EMPRESA FICTICIA 03');
  assert.deepEqual(fic3.byDepartment, [{ department: 'Depto Fict 3', count: 1 }]);
  assert.deepEqual(
    fic1.byDepartment.find((item) => item.department === NO_DEPARTMENT),
    { department: NO_DEPARTMENT, count: 1 },
  );

  // a empresa do arquivo vem do estabelecimento do cabeçalho (não da votação)
  assert.deepEqual(result.aej, [
    { company: 'FIC-01', files: 1, cpfs: 4, noRegistry: 1, otherCompany: 1, bonds: 5, bondsWithoutPunches: 3 },
  ]);
  assert.deepEqual(result.crossCompany, [{ pair: `${establishmentLabel(FICT_CNPJ)} (FIC-01) → FIC-02`, count: 1 }]);
  assert.deepEqual(result.ignored, { inactive: 1, invalidCpf: 1 });
  assert.doesNotMatch(JSON.stringify(result), new RegExp([A, B, C, D, E, F, G, FICT_CNPJ].join('|')));
});

test('AEJC-TC-002 sem planilha de empresas nem CPF do cadastro: empresa não identificada; CPF sem os zeros à esquerda', () => {
  const file = readAej(buildAej({ bonds: [{ id: '1', cpf: D }], punches: [{ bond: '1', at: '2027-03-08T08:00:00-0300' }] }));
  const result = compareAejWithRegistry({ files: [{ parsed: file }], people: [] });
  assert.deepEqual(result.aej, [
    { company: UNKNOWN_COMPANY, files: 1, cpfs: 1, noRegistry: 1, otherCompany: 0, bonds: 1, bondsWithoutPunches: 0 },
  ]);
  assert.equal(establishmentLabel('12345678000140'), '0001-40');
  assert.equal(cpfOf('123.456.789-09'), '12345678909');
  assert.equal(cpfOf('1234567890'), '01234567890');
  assert.equal(cpfOf(''), null);
});

test('AEJC-TC-003 dispensado de registro de ponto (Bruno, 11/12): à parte, nunca "fora do AEJ" nem "no AEJ sem marcação"', () => {
  const file = readAej(
    buildAej({
      bonds: [
        { id: '1', cpf: A },
        { id: '2', cpf: E }, // no AEJ sem marcação, mas dispensado
      ],
      punches: [{ bond: '1', at: '2027-03-08T08:00:00-0300' }],
    }),
  );
  const people = [
    { cpf: A, company: 'FIC-01', active: true, department: 'Depto Fict 1', exempt: true }, // dispensado que marca: só contado
    { cpf: B, company: 'FIC-01', active: true, department: 'Depto Fict 2', exempt: true }, // fora do AEJ, dispensado
    { cpf: C, company: 'FIC-01', active: true, department: 'Depto Fict 2' }, // fora do AEJ, não dispensado
    { cpf: E, company: 'FIC-01', active: true, department: 'Depto Fict 3', exempt: true },
  ];
  const [fic1] = compareAejWithRegistry({ files: [{ parsed: file }], people }).registry;
  assert.deepEqual(
    (({ active, withPunch, withoutPunch, inAejNoPunch, notInAej, exempt, exemptNoPunch }) => ({
      active,
      withPunch,
      withoutPunch,
      inAejNoPunch,
      notInAej,
      exempt,
      exemptNoPunch,
    }))(fic1),
    { active: 4, withPunch: 1, withoutPunch: 3, inAejNoPunch: 0, notInAej: 1, exempt: 3, exemptNoPunch: 2 },
  );
  assert.deepEqual(fic1.notInAejByDepartment, [{ department: 'Depto Fict 2', count: 1 }]);
  assert.deepEqual(fic1.exemptNoPunchByDepartment, [
    { department: 'Depto Fict 2', count: 1 },
    { department: 'Depto Fict 3', count: 1 },
  ]);
});
