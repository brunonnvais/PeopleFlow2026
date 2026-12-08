// Onda 2 / B2b — Uma leitura do RHiD pela porta da origem (API real ou simulador), com TRILHA de cada passo (rhid_read_runs).
// - Marcações: por equipamento, incremental pelo NSR (o maior já gravado + 1), lidas como AFD da Portaria 671 pelo leitor do
//   B2 e gravadas com a MESMA chave do arquivo (REP + NSR): o mesmo AFD pela tela e pela API nunca duplica. Equipamento com
//   AFD inválido não grava nada dele (tudo ou nada por equipamento); os outros seguem.
// - Justificativas: janelas de até 90 dias; gravadas por id (a releitura atualiza a situação e o "excluído").
// - Funcionários NÃO são lidos nesta etapa: a ligação é pelo CPF da marcação + empresa (D55), como no arquivo.
// - API real (dado real) só com o registro LGPD do ponto (P-151): sem ele, a leitura nem começa. O simulador é fictício.
// - 429: espera o Retry-After e tenta de novo (até maxRetries). Ainda não há agendamento nem composição (vem com o B5).
import { randomUUID } from 'node:crypto';
import { RhidRateLimitedError, parseJustification, splitDays } from './rhid-contract.js';
import { readAfd } from '../time-clock/afd-reader.js';
import { planPunchImport, punchKey } from '../time-clock/punch-import.js';
import { PendingDecisionError } from '../shared/errors.js';

export const RHID_RUN_STATUS = Object.freeze({ ok: 'ok', partial: 'partial', failed: 'failed' });

/**
 * @param {{ source: object, punches: object, store: object, companies: () => Promise<object[]>,
 *           collaborators: () => Promise<object[]>, from: string, to: string, allowRealData?: () => Promise<boolean>,
 *           clock?: () => Date, newId?: () => string, maxRetries?: number, sleep?: (ms: number) => Promise<void> }} input
 */
export async function readRhid({
  source,
  punches,
  store,
  companies,
  collaborators,
  from,
  to,
  allowRealData = async () => false,
  clock = () => new Date(),
  newId = randomUUID,
  maxRetries = 3,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const run = {
    id: newId(),
    source: source.kind,
    windowFrom: from,
    windowTo: to,
    startedAt: clock(),
    finishedAt: null,
    status: RHID_RUN_STATUS.ok,
    counts: {
      devices: 0,
      punchesRead: 0,
      punchesInserted: 0,
      notLinked: 0,
      justificationsRead: 0,
      justificationsSaved: 0,
      invalid: 0,
      waits: 0,
    },
    events: [],
  };
  const event = (step, status, details = {}) => run.events.push({ at: clock().toISOString(), step, status, ...details });

  const retrying = async (work) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await work();
      } catch (error) {
        if (!(error instanceof RhidRateLimitedError) || attempt >= maxRetries) throw error;
        run.counts.waits += 1;
        await sleep(error.details.retryAfterSeconds * 1000);
      }
    }
  };

  const failStep = (step, error, details = {}) => {
    run.status = RHID_RUN_STATUS.partial;
    // só o código e a mensagem do núcleo (sem corpo, sem senha); erro inesperado vira código genérico
    event(step, 'erro', {
      ...details,
      code: error?.code ?? 'unexpected',
      message: error?.code ? String(error.message).slice(0, 200) : 'Falha inesperada.',
    });
  };

  try {
    if (source.kind !== 'simulador' && !(await allowRealData())) {
      throw new PendingDecisionError(
        'real-data-lgpd-pending',
        'Leitura do RHiD real só depois do registro LGPD do ponto (P-151).',
        'P-151',
      );
    }

    const devices = await retrying(() => source.devices());
    run.counts.devices = devices.length;
    event('equipamentos', 'ok', { total: devices.length });
    const companyList = await companies();
    const people = await collaborators();
    for (const device of devices) {
      try {
        if (!device.serial)
          throw Object.assign(new Error('sem número de série'), {
            code: 'device-without-serial',
            message: 'Equipamento sem número de série.',
          });
        const lastNsr = await punches.maxNsr(device.serial);
        const text = await retrying(() => source.afd({ deviceId: device.deviceId, nsrFrom: lastNsr + 1, from, to }));
        const parsed = readAfd(text);
        if (parsed.header && parsed.header.repNumber !== device.serial) {
          parsed.errors.push({ line: 1, code: 'device-mismatch', message: 'O AFD veio de outro equipamento.' });
        }

        const keys = parsed.punches.map((punch) => punchKey('afd', punch, parsed.header?.repNumber ?? null));
        const plan = planPunchImport({
          parsed,
          companies: companyList,
          collaborators: people,
          existingKeys: await punches.existingKeys(keys),
        });
        if (!plan.ok && !(plan.errors.length === 1 && plan.errors[0].code === 'no-punches')) {
          run.counts.invalid += 1;
          failStep(
            'marcacoes',
            { code: plan.errors[0].code, message: `Linha ${plan.errors[0].line ?? '—'}: ${plan.errors[0].message}` },
            { device: device.serial },
          );
          continue;
        }

        const inserted = plan.ok ? await punches.insertPunches(plan.records, { fileId: run.id, importedAt: clock() }) : 0;
        run.counts.punchesRead += parsed.punches.length;
        run.counts.punchesInserted += inserted;
        run.counts.notLinked += plan.ok ? plan.totals.notFound : 0;
        event('marcacoes', 'ok', { device: device.serial, fromNsr: lastNsr + 1, read: parsed.punches.length, inserted });
      } catch (error) {
        if (error instanceof RhidRateLimitedError) throw error;
        failStep('marcacoes', error, { device: device.serial ?? null });
      }
    }

    for (const window of splitDays(from, to)) {
      try {
        const items = await retrying(() => source.justifications(window));
        const valid = [];
        for (const item of items) {
          const parsed = parseJustification(item);
          if (parsed.ok) valid.push(parsed.record);
          else run.counts.invalid += 1;
        }

        run.counts.justificationsRead += items.length;
        run.counts.justificationsSaved += await store.saveJustifications(valid, { runId: run.id, seenAt: clock() });
        event('justificativas', 'ok', { from: window.from, to: window.to, read: items.length, valid: valid.length });
      } catch (error) {
        if (error instanceof RhidRateLimitedError) throw error;
        failStep('justificativas', error, { from: window.from, to: window.to });
      }
    }
  } catch (error) {
    run.status = RHID_RUN_STATUS.failed;
    event('leitura', 'erro', {
      code: error?.code ?? 'unexpected',
      message: error?.code ? String(error.message).slice(0, 200) : 'Falha inesperada.',
    });
  }

  run.finishedAt = clock();
  await store.saveRun(run);
  return run;
}
