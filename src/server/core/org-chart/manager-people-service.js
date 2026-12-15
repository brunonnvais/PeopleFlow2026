// 1.2.10 (Bruno, 07/12) — quem é o gestor de cada centro de custo, em 3 formas:
//   (a) a FICHA do colaborador;
//   (b) só o NOME provisório, para quem ainda não tem cadastro (PJ, Diretoria) — o quadro mostra "provisório: falta cadastro";
//   (c) o USUÁRIO só para aprovar — continua no registro de gestores (cost-center-manager-service, A2), que não muda.
// Toda mudança vai à fila e outra pessoa do RH aprova (P-94), inclusive trocar o nome provisório pela ficha. A carga
// inicial vem de uma planilha "gestor por centro de custo" (prévia na tela, UM pedido, tudo ou nada), como a planilha do
// DE → PARA (1.1-A10). O quadro "Gestores" do organograma lê daqui (visível a todos os grupos, G10).
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, DomainError, NotFoundError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, foldedName, normalizeText } from '../shared/values.js';
import { headerKey } from '../import/import-engine.js';
import { safeFileName } from '../import/input-contract.js';

const MODULE = 'cost-center-managers'; // a permissão (ver/editar) é a do registro de gestores (P-127)
/** Módulo da fila (um executor por módulo): o pedido desta pessoa gestora não se confunde com o do usuário que aprova. */
export const MANAGER_PEOPLE_QUEUE_MODULE = 'cost-center-manager-people';
export const MANAGER_PERSON_ENTITY = 'cost-center-manager-person';
const ACTIVE = 'ATIVO';
const MAX_NAME = 200;
/** [DECISÃO TÉCNICA DE SEGURANÇA] linhas por planilha: os centros de custo da cópia são algumas centenas (374 em 12/2026). */
export const MAX_PEOPLE_ROWS = 1000;
/** A faixa do quadro enquanto houver gestor só com o nome (Bruno, 07/12). */
export const PROVISIONAL_BANNER = 'Provisório — até a Meire mandar os dados';
export const PROVISIONAL_TAG = 'provisório: falta cadastro';

/** Colunas da planilha, lidas pelo nome. Empresa + Matrícula = a ficha; sem as duas, o nome vira o provisório. */
export const PEOPLE_COLUMNS = Object.freeze([
  { key: 'costCenter', header: 'Centro de custo', aliases: ['centro de custo (código)', 'código do centro de custo'], required: true },
  { key: 'name', header: 'Gestor', aliases: ['nome do gestor', 'gestor (nome)'], required: true },
  { key: 'company', header: 'Empresa', aliases: ['código da empresa'], required: false },
  { key: 'registration', header: 'Matrícula', aliases: ['matricula'], required: false },
]);

/** "01.01.01.07 — SERBOM ... · TRANSPORTE" ou só "01.01.01.07": o código é o que vem antes do travessão. */
const costCenterCode = (value) =>
  String(normalizeText(String(value ?? '')))
    .split(/\s+[—–-]\s+/)[0]
    .trim();
const describe = (record) => [record.branchName, record.locationName, record.activityName].filter(Boolean).join(' · ');
const lockKey = (costCenter) => `cost-center-person:${caseInsensitiveKey(costCenter)}`;
const LOAD_LOCK = 'cost-center-person:carga';

/**
 * @param {{ store: object, costCenters: () => Promise<object[]>, collaborators: { list(): Promise<object[]>, findById(id: string): Promise<object|null> },
 *           managers: { list(): Promise<{ costCenter: string, userId: string }[]> }, userOf: (userId: string) => Promise<object|null>,
 *           authorizer: object, gate: object, audit: object, transaction?: Function,
 *           pendingFor?: (lockKey: string) => Promise<object|null> }} deps
 *   managers: o registro de gestores (o usuário que aprova, forma c); userOf: o usuário (login e ficha ligada).
 */
export function createManagerPeopleService({
  store,
  costCenters,
  collaborators,
  managers,
  userOf,
  authorizer,
  gate,
  audit,
  transaction,
  pendingFor = async () => null,
}) {
  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      {
        actorUserId: identity.userId,
        actorLogin: identity.login,
        module: MANAGER_PEOPLE_QUEUE_MODULE,
        entityType: MANAGER_PERSON_ENTITY,
        ...change,
      },
      persist,
    );

  async function activeCopy() {
    return new Map(
      (await costCenters()).filter((record) => record.status === ACTIVE).map((record) => [caseInsensitiveKey(record.code), record]),
    );
  }

  /** O que a fila e o histórico mostram: o nome e a forma (sem CPF nem matrícula). */
  async function snapshot(entry) {
    if (!entry) return null;
    if (entry.collaboratorId) {
      const person = await collaborators.findById(entry.collaboratorId);
      return { costCenter: entry.costCenter, manager: person?.name ?? '—', kind: 'ficha' };
    }
    return { costCenter: entry.costCenter, manager: entry.provisionalName, kind: 'provisorio' };
  }

  function validName(value, field = 'nomeProvisorio') {
    const text = typeof value === 'string' ? String(normalizeText(value)) : '';
    if (text.length < 2 || text.length > MAX_NAME) {
      throw new ValidationError('invalid-name', `Informe o nome do gestor (de 2 a ${MAX_NAME} caracteres).`, { field });
    }
    return text;
  }

  async function validCollaborator(collaboratorId) {
    const person = typeof collaboratorId === 'string' && collaboratorId !== '' ? await collaborators.findById(collaboratorId) : null;
    if (!person)
      throw new ValidationError('invalid-collaborator', 'Escolha a ficha de um colaborador do cadastro.', { field: 'colaborador' });
    if (person.status === 'terminated') {
      throw new ValidationError('terminated-collaborator', 'Este colaborador está desligado: escolha outra ficha.', {
        field: 'colaborador',
      });
    }
    return person;
  }

  const registrationKey = (company, registration) =>
    `${foldedName(String(company ?? '')).replace(/^0+/, '')}|${foldedName(String(registration ?? '')).replace(/^0+/, '')}`;

  /** A ficha ATIVA pela Empresa + Matrícula (a tela e a planilha não usam o CPF). */
  async function byRegistration(company, registration) {
    const wanted = registrationKey(company, registration);
    const found = (await collaborators.list()).filter(
      (person) => person.status !== 'terminated' && registrationKey(person.companyCode, person.registration) === wanted,
    );
    if (found.length !== 1) {
      throw new ValidationError(
        'collaborator-not-found',
        found.length === 0 ? 'Nenhuma ficha ativa com essa Empresa e Matrícula.' : 'Mais de uma ficha com essa Empresa e Matrícula.',
        { field: 'colaborador' },
      );
    }
    return found[0];
  }

  /** A entrada a gravar: a ficha OU o nome provisório (nunca os dois). */
  async function entryOf(record, rawInput, version) {
    const byKey =
      typeof rawInput?.company === 'string' &&
      rawInput.company.trim() !== '' &&
      typeof rawInput?.registration === 'string' &&
      rawInput.registration.trim() !== '';
    const input = byKey ? { ...rawInput, collaboratorId: (await byRegistration(rawInput.company, rawInput.registration)).id } : rawInput;
    const hasCollaborator = typeof input?.collaboratorId === 'string' && input.collaboratorId !== '';
    const hasName = typeof input?.provisionalName === 'string' && input.provisionalName.trim() !== '';
    if (hasCollaborator === hasName) {
      throw new ValidationError('one-kind', 'Escolha a ficha do colaborador ou informe só o nome provisório (um dos dois).', {
        field: 'colaborador',
      });
    }
    if (hasCollaborator) {
      const person = await validCollaborator(input.collaboratorId);
      return { costCenter: record.code, collaboratorId: person.id, provisionalName: null, version };
    }
    return { costCenter: record.code, collaboratorId: null, provisionalName: validName(input.provisionalName), version };
  }

  const sameEntry = (a, b) =>
    (a?.collaboratorId ?? null) === (b?.collaboratorId ?? null) && (a?.provisionalName ?? null) === (b?.provisionalName ?? null);

  function labelOf(code, before, after) {
    if (!after) return `Gestor do centro de custo ${code}: retirar ${before?.manager ?? ''}`.trim();
    if (before?.kind === 'provisorio' && after.kind === 'ficha')
      return `Gestor do centro de custo ${code}: trocar o nome provisório pela ficha`;
    return `Gestor do centro de custo ${code}: ${after.kind === 'ficha' ? 'ficha do colaborador' : 'nome provisório'}`;
  }

  /** Persistência de uma linha já conferida (usada pelo definir e pela carga aprovada). */
  async function persistEntry(entry, expectedVersion) {
    await store.save(entry, expectedVersion);
  }

  const service = {
    /**
     * O quadro "Gestores": uma linha por centro de custo ativo da cópia, com a pessoa gestora (ficha, provisório ou só o
     * usuário que aprova) e os totais. Visível a quem vê o organograma (G10).
     */
    async board(identity) {
      await authorizer.ensure(identity, 'org-chart', 'view');
      const copy = await activeCopy();
      const people = new Map((await store.list()).map((entry) => [caseInsensitiveKey(entry.costCenter), entry]));
      const approvers = new Map((await managers.list()).map((entry) => [caseInsensitiveKey(entry.costCenter), entry]));
      const byId = new Map((await collaborators.list()).map((person) => [person.id, person]));
      const rows = [];
      for (const [key, record] of copy) {
        const person = people.get(key);
        const approver = approvers.get(key);
        const user = approver ? await userOf(approver.userId) : null;
        let manager = null;
        if (person?.collaboratorId) {
          const found = byId.get(person.collaboratorId);
          manager = { kind: 'ficha', name: found?.name ?? '—', collaboratorId: person.collaboratorId };
        } else if (person?.provisionalName) {
          manager = { kind: 'provisorio', name: person.provisionalName, collaboratorId: null };
        } else if (user) {
          const linked = user.collaboratorId ? byId.get(user.collaboratorId) : null;
          manager = linked
            ? { kind: 'ficha', name: linked.name ?? '—', collaboratorId: linked.id }
            : { kind: 'usuario', name: user.login ?? '—', collaboratorId: null };
        }
        rows.push({
          costCenter: record.code,
          description: describe(record),
          company: record.companyName ?? '',
          branch: record.branchName ?? '',
          manager,
          approverLogin: user?.login ?? null,
          version: person?.version ?? 0,
        });
      }
      rows.sort((a, b) => a.costCenter.localeCompare(b.costCenter, 'pt-BR'));
      const count = (kind) => rows.filter((row) => (row.manager?.kind ?? null) === kind).length;
      const totals = {
        centros: rows.length,
        ficha: count('ficha'),
        provisorio: count('provisorio'),
        soUsuario: count('usuario'),
        semGestor: count(null),
      };
      return {
        rows,
        totals,
        banner: totals.provisorio > 0 ? PROVISIONAL_BANNER : null,
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
      };
    },

    /** A pessoa gestora atual de um centro de custo (para a tela) e o pedido pendente, se houver. */
    async find(identity, costCenter) {
      await authorizer.ensure(identity, MODULE, 'view');
      const code = costCenterCode(costCenter);
      const record = (await activeCopy()).get(caseInsensitiveKey(code));
      const current = await store.find(code);
      if (!record && !current) throw new NotFoundError();
      const request = await pendingFor(lockKey(code));
      return {
        costCenter: record?.code ?? current.costCenter,
        current: await snapshot(current),
        collaboratorId: current?.collaboratorId ?? null,
        provisionalName: current?.provisionalName ?? null,
        version: current?.version ?? 0,
        pending: request ? { requestId: request.id, requestedAt: request.requestedAt, requestedByLogin: request.requestedByLogin } : null,
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
      };
    },

    /** Define ou troca a pessoa gestora (a ficha ou o nome provisório). `expectedVersion` 0 = ainda sem pessoa. */
    async set(identity, input, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const code = costCenterCode(input?.costCenter);
      const record = (await activeCopy()).get(caseInsensitiveKey(code));
      if (!record)
        throw new ValidationError('not-in-copy', 'Escolha um centro de custo ativo da cópia dos centros de custo.', {
          field: 'centroCusto',
        });
      const current = await store.find(record.code);
      if ((current?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      const entry = await entryOf(record, input, (current?.version ?? 0) + 1);
      if (current && sameEntry(current, entry))
        throw new ValidationError('same-manager', 'Esse já é o gestor atual.', { field: 'colaborador' });
      const before = await snapshot(current);
      const after = await snapshot(entry);
      return write(
        identity,
        {
          operation: current ? 'update' : 'create',
          entityId: caseInsensitiveKey(record.code),
          correlationId,
          approval,
          proposal: {
            label: labelOf(record.code, before, after),
            lockKey: lockKey(record.code),
            before,
            after,
            routing: { steps: [{ kind: 'hr' }] }, // P-94: outra pessoa do RH aprova
            replay: {
              action: 'set',
              args: {
                costCenter: record.code,
                collaboratorId: entry.collaboratorId,
                provisionalName: entry.provisionalName,
                expectedVersion,
              },
            },
          },
        },
        async () => {
          await persistEntry(entry, expectedVersion);
          return { before, after, result: entry };
        },
      );
    },

    /** Retira a pessoa gestora (o centro de custo volta a "sem gestor" no quadro, salvo se houver usuário que aprova). */
    async remove(identity, costCenter, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const code = costCenterCode(costCenter);
      const current = await store.find(code);
      if (!current) throw new NotFoundError();
      if (current.version !== expectedVersion) throw new ConcurrencyError();
      const before = await snapshot(current);
      return write(
        identity,
        {
          operation: 'update',
          entityId: caseInsensitiveKey(code),
          correlationId,
          approval,
          proposal: {
            label: labelOf(current.costCenter, before, null),
            lockKey: lockKey(code),
            before,
            after: null,
            routing: { steps: [{ kind: 'hr' }] },
            replay: { action: 'remove', args: { costCenter: current.costCenter, expectedVersion } },
          },
        },
        async () => {
          await store.remove(code, expectedVersion);
          return { before, after: null, result: { costCenter: current.costCenter } };
        },
      );
    },

    /**
     * Prévia da planilha "gestor por centro de custo": colunas pelo nome; cada linha conferida (centro de custo ativo da
     * cópia; Empresa + Matrícula acham UMA ficha ativa; sem as duas, o nome vira o provisório). Centro de custo repetido é
     * erro nas linhas envolvidas. Totais: ficha, provisório, erros e quantos centros ficam sem gestor depois da carga.
     * @param {{ header: string[], records: { line: number, values: string[] }[] }} table
     */
    async previewLoad(identity, table) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const positions = PEOPLE_COLUMNS.map((column) => {
        const wanted = [column.header, ...column.aliases].map(headerKey);
        return table.header.findIndex((name) => wanted.includes(headerKey(name)));
      });
      const missing = PEOPLE_COLUMNS.filter((column, index) => column.required && positions[index] < 0).map((column) => column.header);
      if (missing.length > 0) {
        throw new ValidationError('missing-columns', `Faltam colunas na planilha: ${missing.join(', ')}.`, {
          field: 'arquivo',
          columns: missing,
        });
      }
      if (table.records.length === 0)
        throw new ValidationError('no-data-rows', 'A planilha não tem linhas (só o cabeçalho).', { field: 'arquivo' });
      if (table.records.length > MAX_PEOPLE_ROWS) {
        throw new ValidationError('too-many-rows', `A planilha tem mais de ${MAX_PEOPLE_ROWS} linhas.`, { field: 'arquivo' });
      }

      const copy = await activeCopy();
      const current = new Map((await store.list()).map((entry) => [caseInsensitiveKey(entry.costCenter), entry]));
      const value = (values, index) => (index >= 0 ? String(values[index] ?? '').trim() : '');

      const rows = [];
      for (const { line, values } of table.records) {
        const code = costCenterCode(value(values, positions[0]));
        const name = value(values, positions[1]);
        const company = value(values, positions[2]);
        const registration = value(values, positions[3]);
        try {
          const record = copy.get(caseInsensitiveKey(code));
          if (!record)
            throw new ValidationError('not-in-copy', `Centro de custo "${code || '(vazio)'}" não está ativo na cópia.`, {
              field: 'centroCusto',
            });
          let entry;
          if (company !== '' || registration !== '') {
            if (company === '' || registration === '') {
              throw new ValidationError('half-key', 'Para a ficha, informe a Empresa e a Matrícula (as duas).', { field: 'colaborador' });
            }
            const found = await byRegistration(company, registration);
            entry = { costCenter: record.code, collaboratorId: found.id, provisionalName: null, name: found.name ?? name };
          } else {
            entry = {
              costCenter: record.code,
              collaboratorId: null,
              provisionalName: validName(name, 'gestor'),
              name: validName(name, 'gestor'),
            };
          }
          const existing = current.get(caseInsensitiveKey(record.code)) ?? null;
          const status = !existing ? 'nova' : sameEntry(existing, entry) ? 'igual' : 'alterada';
          rows.push({
            line,
            centroCusto: record.code,
            descricao: describe(record),
            gestor: entry.name,
            forma: entry.collaboratorId ? 'ficha' : 'provisorio',
            colaboradorId: entry.collaboratorId,
            anterior: await snapshot(existing),
            versaoAnterior: existing?.version ?? 0,
            status,
            error: null,
          });
        } catch (error) {
          if (!(error instanceof DomainError)) throw error;
          rows.push({
            line,
            centroCusto: code,
            descricao: '',
            gestor: name,
            forma: null,
            colaboradorId: null,
            anterior: null,
            versaoAnterior: 0,
            status: 'erro',
            error: error.message,
          });
        }
      }

      const byCostCenter = new Map();
      for (const row of rows.filter((candidate) => candidate.status !== 'erro')) {
        const key = caseInsensitiveKey(row.centroCusto);
        byCostCenter.set(key, [...(byCostCenter.get(key) ?? []), row.line]);
      }
      for (const row of rows) {
        const lines = row.status === 'erro' ? null : byCostCenter.get(caseInsensitiveKey(row.centroCusto));
        if (lines && lines.length > 1) {
          row.status = 'erro';
          row.error = `Centro de custo repetido na planilha (linhas ${lines.join(', ')}).`;
        }
      }

      const valid = rows.filter((row) => row.status !== 'erro');
      const covered = new Set([...current.keys(), ...valid.map((row) => caseInsensitiveKey(row.centroCusto))]);
      const approverKeys = new Set((await managers.list()).map((entry) => caseInsensitiveKey(entry.costCenter)));
      const count = (predicate) => rows.filter(predicate).length;
      return {
        rows,
        totals: {
          linhas: rows.length,
          ficha: count((row) => row.status !== 'erro' && row.forma === 'ficha'),
          provisorio: count((row) => row.status !== 'erro' && row.forma === 'provisorio'),
          novas: count((row) => row.status === 'nova'),
          alteradas: count((row) => row.status === 'alterada'),
          iguais: count((row) => row.status === 'igual'),
          erros: count((row) => row.status === 'erro'),
          // centros de custo ativos sem pessoa gestora nem usuário que aprova, se a planilha for aprovada como está
          semGestorDepois: [...copy.keys()].filter((key) => !covered.has(key) && !approverKeys.has(key)).length,
          centrosAtivos: copy.size,
        },
      };
    },

    /** Envia a planilha como UM pedido (outra pessoa do RH aprova). Tudo ou nada: com erro, ou sem nada novo, nada é enviado. */
    async submitLoad(identity, table, fileName, correlationId) {
      const preview = await this.previewLoad(identity, table);
      if (preview.totals.erros > 0) {
        throw new ValidationError(
          'batch-has-errors',
          'A planilha tem linhas com erro: corrija e envie de novo. Com erro, nada é enviado.',
          {
            field: 'arquivo',
          },
        );
      }
      const changed = preview.rows.filter((row) => row.status === 'nova' || row.status === 'alterada');
      if (changed.length === 0) {
        throw new ValidationError('nothing-to-change', 'Nada novo: todos os centros de custo da planilha já têm esse gestor.', {
          field: 'arquivo',
        });
      }
      const name = safeFileName(fileName) || 'planilha';
      return write(
        identity,
        {
          operation: 'import',
          entityId: 'carga',
          correlationId,
          proposal: {
            label: `Gestor por centro de custo: planilha ${name} (${changed.length} centros de custo; ${preview.totals.ficha} por ficha, ${preview.totals.provisorio} provisórios)`,
            lockKey: LOAD_LOCK,
            before: null,
            after: {
              fileName: name,
              novas: preview.totals.novas,
              alteradas: preview.totals.alteradas,
              iguais: preview.totals.iguais,
              ficha: preview.totals.ficha,
              provisorio: preview.totals.provisorio,
              items: changed.map((row) => ({
                name: row.centroCusto,
                before: row.anterior?.manager ?? null,
                after: `${row.gestor}${row.forma === 'provisorio' ? ` (${PROVISIONAL_TAG})` : ''}`,
              })),
            },
            routing: { steps: [{ kind: 'hr' }] },
            replay: {
              action: 'load',
              args: {
                rows: changed.map((row) => ({
                  costCenter: row.centroCusto,
                  collaboratorId: row.colaboradorId,
                  provisionalName: row.forma === 'provisorio' ? row.gestor : null,
                  expectedVersion: row.versaoAnterior,
                })),
              },
            },
          },
        },
        async () => {
          throw new TypeError('A fila de aprovação não aplica a planilha no envio.');
        },
      );
    },

    /** Aplica a planilha aprovada: se algum centro de custo mudou desde o envio, recusa tudo (reprovar e enviar de novo). */
    async applyLoad(identity, rows, correlationId, { approval }) {
      const copy = await activeCopy();
      for (const row of rows) {
        const current = await store.find(row.costCenter);
        if ((current?.version ?? 0) !== row.expectedVersion || !copy.has(caseInsensitiveKey(row.costCenter))) {
          throw new ValidationError(
            'people-changed',
            'Os gestores mudaram desde o envio da planilha: reprove este pedido e envie a planilha de novo.',
            {
              field: 'arquivo',
            },
          );
        }
        if (row.collaboratorId) await validCollaborator(row.collaboratorId);
      }
      return write(identity, { operation: 'import', entityId: 'carga', correlationId, approval }, async () => {
        for (const row of rows) {
          await persistEntry(
            {
              costCenter: row.costCenter,
              collaboratorId: row.collaboratorId ?? null,
              provisionalName: row.provisionalName ?? null,
              version: row.expectedVersion + 1,
            },
            row.expectedVersion,
          );
        }
        return { before: null, after: { applied: rows.length }, result: { applied: rows.length } };
      });
    },
  };

  return Object.freeze(service);
}

/** Executor da fila: reaplica a ação aprovada como quem gerou. */
export const managerPeopleExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'set') return service.set(identity, args, args.expectedVersion, request.correlationId, { approval });
  if (action === 'remove') return service.remove(identity, args.costCenter, args.expectedVersion, request.correlationId, { approval });
  if (action === 'load') return service.applyLoad(identity, args.rows, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
