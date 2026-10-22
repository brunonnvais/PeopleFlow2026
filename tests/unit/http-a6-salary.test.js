// 1.1-A6 (Q-T3) — salário do colaborador vindo da carga, sobre HTTP (sessão real, seed de F35, repositórios em memória).
// Só quem tem "Salário × ver" vê o valor; cada visualização vai para a trilha de acesso a dado restrito (P-105); a tela não
// edita o salário. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';
import { payrollFields } from '../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../src/server/core/collaborators/collaborator.js';

const salaryViews = async (world) =>
  (await world.audit.list({ entityType: 'restricted-access' }))
    .filter((entry) => entry.after.data === 'salary')
    .map((entry) => entry.after);
const grantSalary = (world, profile) =>
  world.store.addGrant({ profileId: world.profileIds.get(profile), module: 'salary', action: 'view' });
// 1.1-S1 (Q-T4): o seed dá "Salário × ver" a RH, DP, DIRETORIA e ADMIN; os testes partem de um grupo sem a permissão.
const revokeSalary = (world, profile) =>
  world.store.removeGrant({ profileId: world.profileIds.get(profile), module: 'salary', action: 'view' });

test('A6-TC-002 detalhe: o salário só para quem tem "Salário × ver", na trilha; sem a permissão o campo nem vem', async () => {
  await withCollaboratorServer(
    async ({ get, send, store, world }) => {
      const current = await store.findById('c1');
      await store.update({ ...current, salary: 4500, version: 2 }, collaboratorKey(current), 1);
      await revokeSalary(world, 'DP'); // aqui um DP sem a permissão

      const hidden = await (await get('/api/colaboradores/c1', 'dp')).json();
      assert.equal('salario' in hidden, false);
      assert.deepEqual(await salaryViews(world), []);

      await grantSalary(world, 'DP');
      const shown = await (await get('/api/colaboradores/c1', 'dp')).json();
      assert.equal(shown.salario, 'R$ 4.500,00');
      const [view] = await salaryViews(world);
      assert.deepEqual(
        { where: view.where, record: view.record, count: view.count },
        { where: 'Detalhe do colaborador', record: 'c1', count: 1 },
      );
      // Sem salário cadastrado: a linha vem vazia e nada vai para a trilha.
      assert.equal((await (await get('/api/colaboradores/c2', 'dp')).json()).salario, null);
      assert.equal((await salaryViews(world)).length, 1);

      // A tela não digita nem altera o salário (D1 depois do aceite): campo fora do contrato.
      const refused = await send('PUT', '/api/colaboradores/c1', 'rh', { salario: '5.000,00', versao: 2 });
      assert.equal(refused.status, 400);
      assert.equal((await store.findById('c1')).salary, 4500);
    },
    { writable: true },
  );
});

const HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade;salário';
const lineOf = (n, salary) => {
  const fields = payrollFields(n, { name: `Pessoa Fictícia ${n}` });
  return [
    fields.cpf,
    'FIC-01',
    fields.name,
    fields.costCenter,
    fields.department,
    fields.shift,
    `A6-${n}`,
    '01/03/2024',
    'Conferente',
    'CLT',
    'U',
    salary,
  ].join(';');
};

test('A6-TC-003 prévia da carga: "valor restrito" sem a permissão; com ela, o valor e a trilha com quantas linhas', async () => {
  await withCollaboratorServer(
    async ({ upload, get, world }) => {
      await revokeSalary(world, 'RH'); // aqui um RH sem a permissão
      const body = Buffer.from([HEADER, lineOf(201, '4.500,00'), lineOf(202, '')].join('\r\n'), 'utf8');
      const restricted = await (await upload('/api/importacoes/colaboradores/previa', 'rh', body)).json();
      assert.deepEqual(
        restricted.previa.map((row) => row.salario),
        ['valor restrito', null],
      );
      assert.equal(restricted.embaralhado, false);
      // sem o id da prévia (UUID aleatório: pode conter "4500" e fazer o teste falhar ao acaso — CI da C4.2, 22/10)
      const content = JSON.stringify({ ...restricted, id: undefined });
      assert.ok(!content.includes('4500') && !content.includes('4.500'));
      assert.deepEqual(await salaryViews(world), []);

      await grantSalary(world, 'RH');
      const summary = await (await get(`/api/importacoes/${restricted.id}`, 'rh')).json();
      assert.deepEqual(
        summary.previa.map((row) => row.salario),
        ['R$ 4.500,00', null],
      );
      const [view] = await salaryViews(world);
      assert.deepEqual({ where: view.where, count: view.count }, { where: 'Prévia da importação', count: 1 });
    },
    { writable: true },
  );
});

test('A6-TC-004 histórico e pedido: o salário à vista só para quem vê salário; mascarado continua aparecendo como mudança', async () => {
  const { presentHistoryEntry } = await import('../../src/server/core/collaborators/collaborator-history.js');
  const raw = {
    operation: 'update',
    before: { salary: 4500 },
    after: { salary: 5000 },
    occurredAt: '2026-10-19T12:00:00.000Z',
    context: {},
  };
  const masked = { ...raw, before: { salary: '***' }, after: { salary: '***' } };
  assert.deepEqual(presentHistoryEntry(raw, 'rh', { canSeeSalary: true }, raw).mudancas, [
    { campo: 'Salário', antes: 'R$ 4.500,00', depois: 'R$ 5.000,00' },
  ]);
  assert.deepEqual(presentHistoryEntry(masked, 'rh', {}, raw).mudancas, [
    { campo: 'Salário', antes: 'valor restrito', depois: 'valor restrito' },
  ]);
  // Cadastro sem salário: a linha "Salário" nem aparece; com salário, aparece conforme quem vê.
  const created = {
    operation: 'create',
    before: null,
    after: { registration: 'X', salary: null },
    occurredAt: raw.occurredAt,
    context: {},
  };
  assert.ok(!presentHistoryEntry(created, 'rh', { canSeeSalary: true }).mudancas.some((change) => change.campo === 'Salário'));
  const loaded = { ...created, after: { registration: 'X', salary: 3000 } };
  assert.equal(presentHistoryEntry(loaded, 'rh', {}).mudancas.find((change) => change.campo === 'Salário').depois, 'valor restrito');
});
