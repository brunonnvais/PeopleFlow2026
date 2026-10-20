// 1.1-F8 (02; 6.7 S1; P-115, P-122, P-131) — Cargos e salários no núcleo, com o portão da FILA: o salário praticado só
// para quem tem "Salário × ver" (lista, detalhe, CSV, pedido, histórico), cada visualização na trilha de acesso a dado
// restrito (sem o valor), nível opcional, outra pessoa do RH aprova. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createRestrictedAccessLog } from '../../../src/server/core/lgpd/restricted-access.js';
import { createJobTitleService, jobTitleExecutor } from '../../../src/server/core/job-titles/job-title-service.js';
import { presentChanges } from '../../../src/server/core/approvals/approval-presenter.js';
import { parseMoney } from '../../../src/server/core/job-titles/job-title-definitions.js';
import { AccessDeniedError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';

async function setup() {
  const env = await createApprovalWorld();
  // 1.1-S1 (Q-T4): o seed dá "Salário × ver" ao RH; aqui um RH sem a permissão (o rh é quem não vê salário).
  await env.world.store.removeGrant({ profileId: env.world.profileIds.get('RH'), module: 'salary', action: 'view' });
  // rh2 também num grupo com "Salário × ver" (como o grupo de teste do seed fictício, F8-g).
  const salaryGroup = 'perfil-salario-teste';
  await env.world.store.insertProfile({
    id: salaryGroup,
    systemKey: null,
    code: 'SALARIO_TESTE',
    name: 'Ver salário (teste)',
    active: true,
    version: 1,
  });
  await env.world.store.addGrant({ profileId: salaryGroup, module: 'salary', action: 'view' });
  const rh2 = await env.world.store.getUser('u-rh2');
  await env.world.store.saveUser({ ...rh2, profileIds: [...rh2.profileIds, salaryGroup] });
  // P-132: um terceiro RH, também com salário, decide as mudanças de salário pedidas pelo rh2.
  await env.world.store.saveUser({ id: 'u-rh3', active: true, profileIds: [...rh2.profileIds, salaryGroup] });
  const store = env.world.track(createMemoryHrRecordStore());
  const service = createJobTitleService({
    store,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    auditReader: env.world.auditStore,
    transaction: env.world.transaction,
    restrictedAccess: createRestrictedAccessLog({ audit: env.world.audit }),
    currentLoginOf: async () => null,
  });
  env.approvals.registerExecutor('job-titles', jobTitleExecutor(service));
  return { ...env, service, store };
}

async function submit(work) {
  try {
    await work();
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('Esperava o envio para aprovação.');
}

const RH3 = { userId: 'u-rh3', login: 'rh3.ficticio' };
const identityOf = (env, key) => (key === 'rh3' ? RH3 : env.as(key));
const approve = async (env, key, id) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(identityOf(env, key), id, { decision: 'approve', expectedVersion: version }, `corr-${key}`);
};
const grid = (env, key, params = {}) => env.service.grid(env.as(key), new URLSearchParams(params), 'corr');
const salaryViews = async (env) =>
  (await env.world.audit.list({ entityType: 'restricted-access' })).filter((entry) => entry.after.data === 'salary');

/** rh2 (vê salário) cadastra; o rh3 (também vê salário, P-132) aprova. */
async function createAsRh2(env, input) {
  const id = await submit(() => env.service.save(env.as('rh2'), { input }, 'c'));
  await approve(env, 'rh3', id);
  return (await env.store.list('job-titles')).find((record) => record.name === input.cargo);
}

const ANALYST = { departamento: 'Recursos Humanos', cargo: 'Analista de RH', nivel: 'pleno', salario: '4.500,00', mediaMercado: '4800' };

test('F8-TC-001 o salário só aparece para quem tem "Salário × ver": sem a permissão, a coluna nem existe (lista e detalhe)', async () => {
  const env = await setup();
  const record = await createAsRh2(env, ANALYST);
  assert.deepEqual([record.data.level, record.data.salary, record.data.marketAverage], ['Pleno', 4500, 4800]);

  const forRh = await grid(env, 'rh');
  assert.ok(!forRh.columns.some((column) => column.key === 'salario'));
  assert.ok(!('salario' in forRh.rows[0]));
  assert.equal(forRh.canSeeSalary, false);
  const detailRh = await env.service.detail(env.as('rh'), record.id, 'c');
  assert.deepEqual([detailRh.salary, detailRh.hasSalary, detailRh.marketAverage], [undefined, true, 4800]);

  const forRh2 = await grid(env, 'rh2');
  assert.deepEqual(
    forRh2.rows.map((row) => [row.cargo, row.nivel, row.salario, row.mediamercado]),
    [['Analista de RH', 'Pleno', 4500, 4800]],
  );
  assert.equal((await env.service.detail(env.as('rh2'), record.id, 'c')).salary, 4500);
  assert.equal(forRh2.columns.find((column) => column.key === 'salario').money, true);
});

test('F8-TC-002 cada visualização de salário vai para a trilha (quem, onde, quantos), nunca o valor; sem salário à vista, nada', async () => {
  const env = await setup();
  const record = await createAsRh2(env, ANALYST);
  await grid(env, 'rh'); // sem a permissão: não viu salário
  await env.service.detail(env.as('rh'), record.id, 'c');
  assert.equal((await salaryViews(env)).length, 0);

  await grid(env, 'rh2');
  await env.service.detail(env.as('rh2'), record.id, 'c');
  const views = await salaryViews(env);
  assert.deepEqual(
    views.map((entry) => [entry.actorUserId, entry.after.where, entry.after.count]),
    [
      ['u-rh2', 'Cargos e salários (lista)', 1],
      ['u-rh2', 'Cargos e salários (cargo)', 1],
    ],
  );
  assert.ok(!JSON.stringify(views).includes('4500'));
});

test('F8-TC-003 sem "Salário × ver" não se informa o salário; alterar outro campo mantém o salário como estava (F8-b)', async () => {
  const env = await setup();
  const record = await createAsRh2(env, ANALYST);
  await assert.rejects(env.service.save(env.as('rh'), { input: { ...ANALYST, cargo: 'Outro', salario: '1000' } }, 'c'), {
    code: 'invalid-job-title',
    message: 'Para informar o salário praticado é preciso a permissão "Salário × ver".',
  });
  const withoutSalary = Object.fromEntries(Object.entries(ANALYST).filter(([field]) => field !== 'salario'));
  const id = await submit(() =>
    env.service.save(env.as('rh'), { id: record.id, input: { ...withoutSalary, mediaMercado: '5.000,00' }, expectedVersion: 1 }, 'c'),
  );
  await approve(env, 'rh2', id);
  const updated = await env.store.get(record.id);
  assert.deepEqual([updated.data.salary, updated.data.marketAverage], [4500, 5000]);
});

test('F8-TC-004 pedido de aprovação: quem não vê salário lê "valor restrito"; quem vê, o valor; a trilha da alteração guarda o salário mascarável', async () => {
  const env = await setup();
  const id = await submit(() => env.service.save(env.as('rh2'), { input: ANALYST }, 'c'));
  const { request } = await env.approvals.get(env.as('rh'), id);
  const forRh = presentChanges(request, { canSeeSalary: false });
  assert.deepEqual(
    forRh.find((change) => change.campo === 'Salário praticado'),
    { campo: 'Salário praticado', antes: null, depois: 'valor restrito' },
  );
  const forRh2 = presentChanges(request, { canSeeSalary: true });
  assert.equal(forRh2.find((change) => change.campo === 'Salário praticado').depois, 'R$ 4.500,00');
  await assert.rejects(approve(env, 'rh', id), AccessDeniedError); // P-132: o rh não vê salário, não decide
  await approve(env, 'rh3', id);
  const [created] = await env.world.audit.list({ entityType: 'job-title' });
  assert.deepEqual(created.sensitiveFields, ['salary']);
});

test('F8-TC-005 histórico: o rh2 vê o salário (e a visualização vai para a trilha); o rh vê "valor restrito"', async () => {
  const env = await setup();
  const record = await createAsRh2(env, ANALYST);
  const id = await submit(() =>
    env.service.save(env.as('rh2'), { id: record.id, input: { ...ANALYST, salario: '4.800,00' }, expectedVersion: 1 }, 'c'),
  );
  await approve(env, 'rh3', id);
  const salaryChange = (history) => history.itens[0].mudancas.find((change) => change.campo === 'Salário praticado');
  assert.deepEqual(salaryChange(await env.service.history(env.as('rh'), record.id, 1, 'c')), {
    campo: 'Salário praticado',
    antes: 'valor restrito',
    depois: 'valor restrito',
  });
  assert.equal((await salaryViews(env)).length, 0);
  const forRh2 = await env.service.history(env.as('rh2'), record.id, 1, 'c');
  assert.deepEqual(
    [forRh2.itens[0].operacao, salaryChange(forRh2).antes, salaryChange(forRh2).depois],
    ['Alteração', 'R$ 4.500,00', 'R$ 4.800,00'],
  );
  assert.deepEqual(
    (await salaryViews(env)).map((entry) => [entry.after.where, entry.after.count]),
    [['Cargos e salários (histórico)', 2]],
  );
});

test('F8-TC-006 validação: departamento e cargo obrigatórios; nível opcional (Júnior, Pleno, Sênior); valor em reais; único por departamento + cargo + nível', async () => {
  const env = await setup();
  await assert.rejects(
    env.service.save(env.as('rh'), { input: { departamento: '', cargo: '', nivel: 'Master', mediaMercado: 'abc' } }, 'c'),
    (error) => {
      assert.deepEqual(
        error.details.errors.map((item) => item.field),
        ['departamento', 'cargo', 'nivel', 'mediaMercado'],
      );
      return true;
    },
  );
  const errors = [];
  assert.deepEqual(
    ['4.500,00', '4500.5', 'R$ 1.234,56', 3200, '', '-1', '1,234'].map((raw) => parseMoney(raw, 'f', 'Valor', errors)),
    [4500, 4500.5, 1234.56, 3200, null, null, null],
  );
  assert.equal(errors.length, 2);
  // 1.1-A6: centavos que o ponto flutuante não representa exatamente (0,07; 1,12; 9.070,47) são aceitos; 3 casas, não.
  const more = [];
  assert.deepEqual(
    ['0,07', '1,12', '9.070,47', 9070.47, 0.1 + 0.2, 1.005].map((raw) => parseMoney(raw, 'f', 'Valor', more)),
    [0.07, 1.12, 9070.47, 9070.47, 0.3, null],
  );
  assert.equal(more.length, 1);
  await createAsRh2(env, { departamento: 'Operação', cargo: 'Coordenador de Logística' }); // sem nível
  await createAsRh2(env, { departamento: 'RH', cargo: 'Analista', nivel: 'Júnior' });
  await createAsRh2(env, { departamento: 'RH', cargo: 'Analista', nivel: 'Sênior' }); // mesmo cargo, outro nível
  await assert.rejects(env.service.save(env.as('rh'), { input: { departamento: 'rh', cargo: ' analista ', nivel: 'júnior' } }, 'c'), {
    code: 'duplicate-job-title',
  });
  const levels = (await grid(env, 'rh', { 'filtro.nivel': 'Sem nível' })).rows.map((row) => row.cargo);
  assert.deepEqual(levels, ['Coordenador de Logística']);
});

test('F8-TC-007 permissões (P-131): RH mantém e exporta; DP vê e exporta; Gestor de área vê; o resto não; outro RH aprova', async () => {
  const env = await setup();
  const id = await submit(() => env.service.save(env.as('rh'), { input: { departamento: 'RH', cargo: 'Analista' } }, 'c'));
  await assert.rejects(approve(env, 'rh', id), AccessDeniedError); // quem pediu não aprova
  await approve(env, 'rh2', id);
  for (const key of ['dp', 'gestorArea']) {
    assert.equal((await grid(env, key)).canEdit, false, key);
    await assert.rejects(env.service.save(env.as(key), { input: { departamento: 'X', cargo: 'Y' } }, 'c'), AccessDeniedError);
  }

  assert.equal((await grid(env, 'dp')).canExport, true);
  await assert.rejects(env.service.exportCsv(env.as('gestorArea'), new URLSearchParams(), 'c'), AccessDeniedError);
  for (const key of ['gestor', 'diretoria', 'admin']) await assert.rejects(grid(env, key), AccessDeniedError, key);
});

test('F8-TC-008 CSV: o salário só para quem vê salário, em reais (4500,00), e a exportação fica na trilha', async () => {
  const env = await setup();
  await createAsRh2(env, ANALYST);
  const read = async (key) => {
    const csv = await env.service.exportCsv(env.as(key), new URLSearchParams(), 'c');
    let text = '';
    for await (const chunk of csv.chunks()) text += chunk;
    return text;
  };

  const withoutSalary = await read('rh');
  assert.ok(!withoutSalary.includes('Salário praticado') && !withoutSalary.includes('4500'));
  assert.equal((await salaryViews(env)).length, 0);
  const withSalary = await read('rh2');
  assert.match(withSalary, /Salário praticado/);
  assert.match(withSalary, /;4500,00;4800,00;/);
  assert.deepEqual(
    (await salaryViews(env)).map((entry) => [entry.after.where, entry.after.count]),
    [['Cargos e salários (CSV)', 1]],
  );
});

test('F8-TC-009 inativar e reativar pela fila; nada é excluído', async () => {
  const env = await setup();
  const record = await createAsRh2(env, ANALYST);
  await approve(env, 'rh', await submit(() => env.service.setActive(env.as('rh2'), record.id, false, 1, 'c')));
  assert.equal((await env.store.get(record.id)).active, false);
  assert.deepEqual(
    (await grid(env, 'rh', { 'filtro.situacao': 'inativo' })).rows.map((row) => row.cargo),
    ['Analista de RH'],
  );
  await approve(env, 'rh2', await submit(() => env.service.setActive(env.as('rh'), record.id, true, 2, 'c')));
  assert.equal((await env.store.get(record.id)).active, true);
});

test('F8-TC-010 P-132: pedido que inclui ou altera o salário só é decidido por quem vê salário; o rh vê o pedido com o aviso, sem decidir', async () => {
  const env = await setup();
  const id = await submit(() => env.service.save(env.as('rh2'), { input: ANALYST }, 'c'));
  const forRh = await env.approvals.get(env.as('rh'), id);
  assert.deepEqual(
    [forRh.request.steps[0].label, forRh.canDecide, forRh.waiting],
    ['RH com "Salário × ver"', false, ['Aguarda decisão de quem pode ver salário.']],
  );
  assert.deepEqual(await env.approvals.listForDecision(env.as('rh')), []); // não está na fila de quem não pode decidir
  assert.deepEqual(
    (await env.approvals.listForDecision(RH3)).map((request) => request.id),
    [id],
  );
  const forRh3 = await env.approvals.get(RH3, id);
  assert.deepEqual([forRh3.canDecide, forRh3.waiting], [true, []]);
  await assert.rejects(approve(env, 'rh', id), AccessDeniedError);
  await approve(env, 'rh3', id);
  assert.equal((await env.store.list('job-titles'))[0].data.salary, 4500);
});

test('F8-TC-011 P-132: pedido de cargo sem mudança de salário segue como antes (outra pessoa do RH, sem a permissão de salário)', async () => {
  const env = await setup();
  const record = await createAsRh2(env, ANALYST);
  const id = await submit(() =>
    env.service.save(env.as('rh2'), { id: record.id, input: { ...ANALYST, mediaMercado: '5.000,00' }, expectedVersion: 1 }, 'c'),
  );
  const forRh = await env.approvals.get(env.as('rh'), id);
  assert.deepEqual([forRh.request.steps[0].label, forRh.canDecide, forRh.waiting], ['RH', true, []]);
  await approve(env, 'rh', id);
  const inactivate = await submit(() => env.service.setActive(env.as('rh2'), record.id, false, 2, 'c'));
  assert.equal((await env.approvals.get(env.as('rh'), inactivate)).canDecide, true); // inativar não muda o salário
});

test('F8-TC-012 QA do F8: a visualização no histórico vai para a trilha com o nome do cargo, não o id', async () => {
  const env = await setup();
  const record = await createAsRh2(env, ANALYST);
  await env.service.history(env.as('rh2'), record.id, 1, 'c');
  const [view] = (await salaryViews(env)).filter((entry) => entry.after.where === 'Cargos e salários (histórico)');
  assert.deepEqual([view.after.recordLabel, view.after.record], ['Analista de RH Pleno (Recursos Humanos)', record.id]);
});
