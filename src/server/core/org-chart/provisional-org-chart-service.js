// Organograma provisório (pedido do Tadeu, 26/11) — casos de uso: ver, carregar uma versão e trocar a fonte (provisório ↔
// automático). Carregar e trocar vão para a fila: quem tem "Organograma provisório × editar" (no seed, o ADMIN) pede e a
// Diretoria aprova (etapa "board"; quem pede não aprova, D51). O automático (P-78) só pode ser escolhido quando houver gestor
// de centro de custo com o usuário ligado à ficha (sem isso a árvore automática fica vazia); até lá, o provisório é o padrão.
import { applyChange } from '../shared/apply-change.js';
import { AccessDeniedError, ConcurrencyError, ValidationError } from '../shared/errors.js';
import { parseProvisionalOrgChart, summarizeProvisionalOrgChart } from './provisional-org-chart.js';

export const PROVISIONAL_MODULE = 'org-chart-provisional';
export const PROVISIONAL_ENTITY = 'provisional-org-chart';
export const PROVISIONAL_LOCK_KEY = 'org-chart-provisional';
export const ORG_CHART_SOURCES = Object.freeze({ provisional: 'provisorio', automatic: 'automatico' });
const SOURCE_LABELS = Object.freeze({
  provisorio: 'Provisório (montado pela Diretoria)',
  automatico: 'Automático (gestor do centro de custo, P-78)',
});

/** "DD/MM" no horário de Brasília (a faixa do topo: "versão DD/MM"). */
export function versionLabel(iso) {
  if (!iso) return null;
  const local = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000);
  return `${String(local.getUTCDate()).padStart(2, '0')}/${String(local.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * @param {{ store: { get(): Promise<object|null>, save(record: object, expectedVersion: number): Promise<void> },
 *           authorizer: object, gate: object, audit: object, transaction?: Function, clock?: () => Date,
 *           automaticAvailable: () => Promise<boolean>, pendingFor?: (lockKey: string) => Promise<object|null> }} deps
 */
export function createProvisionalOrgChartService({
  store,
  authorizer,
  gate,
  audit,
  transaction,
  clock = () => new Date(),
  automaticAvailable,
  pendingFor = async () => null,
}) {
  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: PROVISIONAL_MODULE, entityType: PROVISIONAL_ENTITY, ...change },
      persist,
    );

  const current = async () => (await store.get()) ?? { version: 0, document: null, source: ORG_CHART_SOURCES.provisional, appliedAt: null };
  const snapshot = (record) => ({
    source: SOURCE_LABELS[record.source] ?? record.source,
    ...(record.document ? summarizeProvisionalOrgChart(record.document) : {}),
  });

  async function ensureEditor(identity) {
    if (!identity?.userId) throw new AccessDeniedError();
    await authorizer.ensure(identity, PROVISIONAL_MODULE, 'edit');
  }

  /** A fonte em vigor: o provisório, salvo se o automático foi escolhido e tem árvore; sem provisório carregado, o automático. */
  async function effectiveSource(record) {
    if (!record.document) return ORG_CHART_SOURCES.automatic;
    if (record.source === ORG_CHART_SOURCES.automatic && (await automaticAvailable())) return ORG_CHART_SOURCES.automatic;
    return ORG_CHART_SOURCES.provisional;
  }

  return Object.freeze({
    /** O que a tela do organograma precisa: o documento (se em vigor), a versão e o que esta identidade pode fazer. */
    async view(identity) {
      if (!identity?.userId) throw new AccessDeniedError();
      await authorizer.ensure(identity, 'org-chart', 'view');
      const record = await current();
      const effective = await effectiveSource(record);
      const canEdit = await authorizer.can(identity, PROVISIONAL_MODULE, 'edit');
      const pending = canEdit ? await pendingFor(PROVISIONAL_LOCK_KEY) : null;
      return {
        effective,
        chosen: record.source,
        // duas abas (Bruno, 07/12): a aba "Áreas — provisório" mostra sempre a versão carregada, qualquer que seja a fonte
        document: record.document,
        loaded: record.document !== null,
        versionLabel: versionLabel(record.appliedAt),
        appliedAt: record.appliedAt,
        version: record.version,
        canEdit,
        automaticAvailable: canEdit ? await automaticAvailable() : null,
        pending: pending
          ? { requestId: pending.id, requestedAt: pending.requestedAt, requestedByLogin: pending.requestedByLogin, label: pending.label }
          : null,
      };
    },

    /** Carrega uma versão nova (o documento inteiro): vai à Diretoria. */
    async load(identity, rawDocument, expectedVersion, correlationId, { approval } = {}) {
      await ensureEditor(identity);
      const document = parseProvisionalOrgChart(rawDocument);
      const record = await current();
      if (record.version !== expectedVersion) throw new ConcurrencyError();
      const before = record.document ? snapshot(record) : null;
      const appliedAt = clock().toISOString();
      const next = { ...record, document, appliedAt, version: record.version + 1 };
      const after = snapshot(next);
      return write(
        identity,
        {
          operation: record.document ? 'update' : 'create',
          entityId: PROVISIONAL_LOCK_KEY,
          correlationId,
          approval,
          proposal: {
            label: `Organograma provisório: nova versão (${after.areas} áreas, ${after.levels} níveis)`,
            lockKey: PROVISIONAL_LOCK_KEY,
            before,
            after,
            routing: { steps: [{ kind: 'board' }] },
            replay: { action: 'load', args: { document, expectedVersion } },
          },
        },
        async () => {
          await store.save(next, expectedVersion);
          return { before, after, result: { version: next.version } };
        },
      );
    },

    /** Troca a fonte do organograma (provisório ↔ automático): vai à Diretoria. O automático exige árvore (P-78). */
    async setSource(identity, source, expectedVersion, correlationId, { approval } = {}) {
      await ensureEditor(identity);
      if (!Object.values(ORG_CHART_SOURCES).includes(source)) {
        throw new ValidationError('invalid-source', 'Fonte do organograma: provisorio ou automatico.', { field: 'fonte' });
      }

      const record = await current();
      if (record.version !== expectedVersion) throw new ConcurrencyError();
      if (record.source === source) throw new ValidationError('same-source', 'Essa já é a fonte escolhida.', { field: 'fonte' });
      if (source === ORG_CHART_SOURCES.automatic && !(await automaticAvailable())) {
        throw new ValidationError(
          'automatic-unavailable',
          'Ainda não há gestor de centro de custo com o usuário ligado à ficha (P-78): o organograma automático ficaria vazio. O provisório continua.',
          { field: 'fonte' },
        );
      }

      const before = { source: SOURCE_LABELS[record.source] };
      const after = { source: SOURCE_LABELS[source] };
      const next = { ...record, source, version: record.version + 1 };
      return write(
        identity,
        {
          operation: 'update',
          entityId: PROVISIONAL_LOCK_KEY,
          correlationId,
          approval,
          proposal: {
            label: `Organograma: usar o ${source === ORG_CHART_SOURCES.automatic ? 'automático' : 'provisório'}`,
            lockKey: PROVISIONAL_LOCK_KEY,
            before,
            after,
            routing: { steps: [{ kind: 'board' }] },
            replay: { action: 'source', args: { source, expectedVersion } },
          },
        },
        async () => {
          await store.save(next, expectedVersion);
          return { before, after, result: { version: next.version } };
        },
      );
    },
  });
}

/** Executor da fila: reaplica a mudança aprovada como quem pediu. */
export const provisionalOrgChartExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'load') return service.load(identity, args.document, args.expectedVersion, request.correlationId, { approval });
  if (action === 'source') return service.setSource(identity, args.source, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
