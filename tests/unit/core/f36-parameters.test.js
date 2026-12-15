// F36 — parametrização. As definições abaixo são SINTÉTICAS (o catálogo da 1.0 está vazio: P-42).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARAMETER_CATALOG, defineCatalog } from '../../../src/server/core/parameters/parameter-definitions.js';
import { createParameterService } from '../../../src/server/core/parameters/parameter-service.js';
import { createAuditQueryService } from '../../../src/server/core/audit/audit-query-service.js';
import { createApprovalRequiredGate } from '../../../src/server/core/audit/change-gate.js';
import { AccessDeniedError, ChangeNotApprovedError, ConcurrencyError, NotFoundError } from '../../../src/server/core/shared/errors.js';
import { createMemoryParameterStore } from '../../../src/server/adapters/memory/memory-parameter-store.js';
import { createAccessWorld } from '../../helpers/access-world.js';

const SYNTHETIC_CATALOG = [
  { key: 'teste.dias-limite', label: 'Dias limite (teste)', type: 'integer', min: 1, max: 90, initialValue: 30, origin: 'sintético' },
  { key: 'teste.percentual', label: 'Percentual (teste)', type: 'decimal', min: 0, max: 100, initialValue: 6.64, origin: 'sintético' },
  { key: 'teste.ligado', label: 'Ligado (teste)', type: 'boolean', initialValue: false, origin: 'sintético' },
  { key: 'teste.modo', label: 'Modo (teste)', type: 'text', options: ['rapido', 'completo'], initialValue: 'rapido', origin: 'sintético' },
  { key: 'teste.codigo', label: 'Código (teste)', type: 'integer', initialValue: 1234, origin: 'sintético', sensitive: true },
];

async function setup(overrides = {}) {
  const world = await createAccessWorld();
  const service = createParameterService({
    catalog: SYNTHETIC_CATALOG,
    store: createMemoryParameterStore(),
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    ...overrides,
  });
  return { world, service, rh: world.identity('rh') };
}

test('F36-TC-001 catálogo: só o que a especificação diz ser parametrizável — o nível de corte do organograma (01, G6), 1 a 10, inicial 4; o prazo da Central (9.1; 1.1-C4.1, X-3), 1 a 30 dias úteis, inicial 2; o limite de férias acumuladas (04), sem valor (ON2-5); a tolerância de atraso do ponto (05), 5 min por marcação e 10 por dia (P-150; a jornada vem do AEJ)', () => {
  assert.deepEqual(
    PARAMETER_CATALOG.map((definition) => [definition.key, definition.type, definition.initialValue, definition.min, definition.max]),
    [
      ['organograma.nivel-corte', 'integer', 4, 1, 10],
      ['central.prazo-dias-uteis', 'integer', 2, 1, 30],
      ['ferias.limite-acumulo-dias', 'integer', null, 1, 365], // Onda 2 / B4: sem valor até a ON2-5
      // Onda 2 / B5: sem valor até a ON2-12 (falta e atraso não são calculados)
      // P-150 (Bruno, 10/12): dias de trabalho e horário de entrada saíram (vêm do AEJ); só a tolerância é parâmetro
      ['ponto.tolerancia-atraso-minutos', 'integer', 5, 0, 120],
      ['ponto.tolerancia-atraso-diaria-minutos', 'integer', 10, 0, 240],
      // Onda 2 / B6: sem valor até a P-152 (o CSV da ponte do FLIT não é cortado por data)
      ['ponto.flit-ultimo-dia', 'text', null, undefined, undefined],
      // Onda 2 / B7: sem valor até a ON2-14 (regra D5; o relatório só conta os dias)
      ['beneficios.va-dias', 'text', null, undefined, undefined],
      ['beneficios.refeicao-dias', 'text', null, undefined, undefined],
      ['beneficios.vt-dias', 'text', null, undefined, undefined],
      // Onda 3 / O3-3: sem valor até a ON3-3 (registro incompleto e tolerância presença × ponto)
      ['presenca.horas-sem-saida', 'integer', null, 1, 24],
      ['presenca.tolerancia-minutos', 'integer', null, 0, 240],
    ],
  );
});

test('F36-TC-002 tipo: inteiro, decimal, booleano e texto validados no servidor', async () => {
  const { service, rh } = await setup();
  await assert.rejects(service.update(rh, 'teste.dias-limite', { value: 'trinta' }, 0, 'c'), { code: 'invalid-parameter-value' });
  await assert.rejects(service.update(rh, 'teste.dias-limite', { value: 12.5 }, 0, 'c'), { code: 'invalid-parameter-value' });
  await assert.rejects(service.update(rh, 'teste.percentual', { value: 'abc' }, 0, 'c'), { code: 'invalid-parameter-value' });
  await assert.rejects(service.update(rh, 'teste.ligado', { value: 'sim' }, 0, 'c'), { code: 'invalid-parameter-value' });
  await assert.rejects(service.update(rh, 'teste.modo', { value: 'outro' }, 0, 'c'), { code: 'invalid-parameter-value' });

  assert.equal((await service.update(rh, 'teste.dias-limite', { value: ' 45 ' }, 0, 'c')).value, 45);
  assert.equal((await service.update(rh, 'teste.percentual', { value: '7,5' }, 0, 'c')).value, 7.5);
  assert.equal((await service.update(rh, 'teste.ligado', { value: true }, 0, 'c')).value, true);
});

test('F36-TC-003 limites: fora da faixa é recusado com mensagem sem eco do valor', async () => {
  const { service, rh } = await setup();
  for (const value of [0, 91, -5]) {
    try {
      await service.update(rh, 'teste.dias-limite', { value }, 0, 'c');
      assert.fail('deveria recusar');
    } catch (error) {
      assert.equal(error.code, 'invalid-parameter-value');
      assert.equal(error.details.field, 'teste.dias-limite');
      assert.match(error.message, /entre 1 e 90/);
    }
  }

  assert.equal((await service.update(rh, 'teste.dias-limite', { value: 90 }, 0, 'c')).value, 90);
});

test('F36-TC-004 concorrência: duas alterações a partir da mesma versão; a segunda é recusada', async () => {
  const { service, rh } = await setup();
  const read = await service.get(rh, 'teste.dias-limite');
  await service.update(rh, 'teste.dias-limite', { value: 40 }, read.version, 'c1');
  await assert.rejects(service.update(rh, 'teste.dias-limite', { value: 50 }, read.version, 'c2'), ConcurrencyError);
  assert.equal((await service.get(rh, 'teste.dias-limite')).value, 40);
});

test('F36-TC-005 ativo/inativo: parâmetro inativo não está em vigor; reativado volta a valer', async () => {
  const { service, rh } = await setup();
  assert.equal(await service.requireActiveValue('teste.dias-limite'), 30);
  await service.update(rh, 'teste.dias-limite', { active: false }, 0, 'c1');
  await assert.rejects(service.requireActiveValue('teste.dias-limite'), { code: 'parameter-inactive' });
  await service.update(rh, 'teste.dias-limite', { active: true }, 1, 'c2');
  assert.equal(await service.requireActiveValue('teste.dias-limite'), 30);
});

test('F36-TC-006 histórico pela auditoria: canônico com antes/depois reais; valor sensível classificado e mascarado na leitura', async () => {
  const { world, service, rh } = await setup();
  await service.update(rh, 'teste.dias-limite', { value: 60 }, 0, 'corr-a');
  await service.update(rh, 'teste.codigo', { value: 9876 }, 0, 'corr-b');
  const [first, second] = await world.audit.list({ entityType: 'parameter' });
  assert.equal(first.before.value, 30);
  assert.equal(first.after.value, 60);
  assert.equal(first.correlationId, 'corr-a');
  assert.equal(second.after.value, 9876);
  assert.deepEqual(second.sensitiveFields, ['value']);

  await world.store.addGrant({ profileId: world.profileIds.get('RH'), module: 'audit', action: 'view' });
  const projected = await createAuditQueryService({ audit: world.audit, authorizer: world.authorizer }).list(rh, {
    entityType: 'parameter',
  });
  assert.equal(projected[1].after.value, '***');
  assert.ok(!JSON.stringify(projected[1]).includes('9876'));
});

test('F36-TC-007 só quem tem permissão consulta e altera; chave inexistente não existe', async () => {
  const { world, service, rh } = await setup();
  await assert.rejects(service.list(world.identity('diretoria')), AccessDeniedError);
  await assert.rejects(service.update(world.identity('dp'), 'teste.dias-limite', { value: 10 }, 0, 'c'), AccessDeniedError);
  await assert.rejects(service.get(rh, 'nao.existe'), NotFoundError);
  assert.equal((await service.list(rh)).length, SYNTHETIC_CATALOG.length);
});

test('F36-TC-008 portão D10 recusando: valor não muda', async () => {
  const { service, rh } = await setup({ gate: createApprovalRequiredGate() });
  await assert.rejects(service.update(rh, 'teste.dias-limite', { value: 10 }, 0, 'c'), ChangeNotApprovedError);
  assert.equal(await service.requireActiveValue('teste.dias-limite'), 30);
});

test('F36-TC-009 catálogo inválido é recusado na montagem (chave repetida, valor inicial fora do limite, sem origem)', () => {
  const base = SYNTHETIC_CATALOG[0];
  assert.throws(() => defineCatalog([base, base]), /repetida/);
  assert.throws(() => defineCatalog([{ ...base, initialValue: 500 }]), { code: 'invalid-parameter-value' });
  assert.throws(() => defineCatalog([{ ...base, origin: undefined }]), /incompleta/);
  assert.throws(() => defineCatalog([{ ...base, key: 'SemPonto' }]), /inválida/);
});

test('F36-TC-020 P-150 (10/12): a jornada vem do AEJ — sem "dias de trabalho" nem "horário de entrada"; tolerâncias inteiras', async () => {
  const { PARAMETER_CATALOG: catalog, validateParameterValue: check } =
    await import('../../../src/server/core/parameters/parameter-definitions.js');
  assert.equal(
    catalog.find((definition) => definition.key === 'ponto.horario-entrada'),
    undefined,
  );
  assert.equal(
    catalog.find((definition) => definition.key === 'ponto.dias-de-trabalho'),
    undefined,
  );
  const perDay = catalog.find((definition) => definition.key === 'ponto.tolerancia-atraso-diaria-minutos');
  assert.equal(check(perDay, 10), 10);
  for (const wrong of [-1, 241, 2.5]) assert.throws(() => check(perDay, wrong), { code: 'invalid-parameter-value' });
});

test('F36-TC-021 Onda 2 / B6 e B7: último dia do FLIT só dd/mm/aaaa (P-152); dias de VA, refeição e VT só das opções (ON2-14)', async () => {
  const { PARAMETER_CATALOG: catalog, validateParameterValue: check } =
    await import('../../../src/server/core/parameters/parameter-definitions.js');
  const lastDay = catalog.find((definition) => definition.key === 'ponto.flit-ultimo-dia');
  assert.equal(lastDay.pendingQuestion, 'P-152');
  assert.equal(check(lastDay, '31/01/2027'), '31/01/2027');
  for (const wrong of ['2027-01-31', '31/1/2027', '32/01/2027', '31/13/2027'])
    assert.throws(() => check(lastDay, wrong), { code: 'invalid-parameter-value' });
  for (const key of ['beneficios.va-dias', 'beneficios.refeicao-dias', 'beneficios.vt-dias']) {
    const definition = catalog.find((item) => item.key === key);
    assert.equal(definition.pendingQuestion, 'ON2-14');
    assert.equal(check(definition, 'Dias com marcação'), 'Dias com marcação');
    assert.equal(check(definition, 'Dias de trabalho sem falta nem ausência'), 'Dias de trabalho sem falta nem ausência');
    assert.throws(() => check(definition, 'Todos os dias'), { code: 'invalid-parameter-value' });
  }
});
