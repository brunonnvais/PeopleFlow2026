// 1.2-esocial-custo — Teste de VOLUME: 45.000 XML sintéticos (15.000 trabalhadores × S-1200, S-5001 e S-5003) em 3 .zip, como os
// pacotes de setembro estimados na 1.1-G2. Leitura um arquivo por vez, XSD oficial em lotes e montagem da competência dentro
// do tempo e sem rejeitados. Nenhum dado real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCostPackage } from '../../src/server/adapters/esocial-xml/esocial-cost-package.js';
import { assembleCompetence } from '../../src/server/core/personnel-cost/cost-package.js';
import { worker, zipOf } from '../helpers/esocial-cost-samples.js';

const WORKERS = 15_000;
/** [ASSUNÇÃO TÉCNICA TEMPORÁRIA] tempo máximo aceito para 45 mil XML nesta máquina de teste (medido: bem abaixo). */
const BUDGET_MS = 120_000;

test(
  'CC-TC-020 volume: 45.000 XML sintéticos em 3 .zip — todos lidos e validados pelo XSD, competência montada dentro do tempo',
  { timeout: 300_000 },
  async () => {
    const zips = [];
    for (let part = 0; part < 3; part += 1) {
      const files = [];
      for (let n = part * (WORKERS / 3); n < (part + 1) * (WORKERS / 3); n += 1) files.push(...worker(n + 1000).files);
      zips.push({ name: `pacote-${part + 1}.zip`, bytes: zipOf(files) });
    }

    const started = Date.now();
    const progress = [];
    const result = await readCostPackage(zips, {
      maxUploadBytes: 1024 * 1024 * 1024,
      onProgress: (done, total, phase) => progress.push({ done, total, phase }),
    });
    const assembled = assembleCompetence(result.events, { competence: '2026-08' });
    const elapsed = Date.now() - started;
    assert.equal(result.files, 45_000);
    assert.deepEqual(result.counts, { 'S-1200': WORKERS, 'S-5001': WORKERS, 'S-5003': WORKERS });
    assert.equal(result.rejected.length, 0);
    assert.equal(assembled.rows.length, WORKERS);
    assert.ok(
      progress.some((item) => item.phase === 'leitura' && item.done < item.total),
      'progresso parcial informado',
    );
    assert.ok(elapsed < BUDGET_MS, `45 mil XML em ${elapsed} ms (limite ${BUDGET_MS} ms)`);
    const company = assembled.companies[0];
    assert.equal(company.inssBase.rubrics, company.inssBase.s5001);
    assert.equal(company.fgts.calculated, company.fgts.s5003);
  },
);
