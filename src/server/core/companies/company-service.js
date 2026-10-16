// b8 (D55; P-107) — "Empresas do grupo": código da empresa (o mesmo do cadastro e da carga) × raiz do CNPJ (8 dígitos,
// como vem em ideEmpregador/nrInsc do eSocial) × nome. Liga o XML do eSocial ao cadastro pela chave CPF + código da empresa.
// O DP mantém; toda alteração passa pela dupla checagem (RH aprova — D51, "o resto"). Os valores reais dependem da Meire
// (P-107). Guardado no repositório da parametrização (F36), chave "companies.registry", com versão e trilha.
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';

/** QA do b8: a lista segue o padrão (F38): busca, filtros, ordenação e CSV, em memória (poucas empresas). */
export const COMPANY_GRID = defineGrid({
  id: 'empresas-do-grupo',
  columns: [
    { key: 'codigo', label: 'Código', type: 'text', field: 'code', filter: true, searchable: true, principal: true },
    { key: 'cnpjraiz', label: 'Raiz do CNPJ', type: 'text', field: 'cnpjRoot', filter: true, searchable: true, nowrap: true },
    { key: 'nome', label: 'Nome', type: 'text', field: 'name', filter: true, searchable: true },
  ],
  defaultSort: { key: 'codigo', direction: 'asc' },
});

const MODULE = 'companies';
const KEY = 'companies.registry';
export const MAX_COMPANY_CODE = 20;
export const MAX_COMPANY_NAME = 100;

/** Raiz do CNPJ (8 dígitos) de um número de inscrição do XML (raiz ou CNPJ completo, com ou sem pontuação). */
export function cnpjRoot(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length === 8 || digits.length === 14 ? digits.slice(0, 8) : null;
}

/**
 * @param {{ store: { get(key: string): Promise<object|null>, save(record: object, expectedVersion: number): Promise<void> },
 *           authorizer: object, gate: object, audit: object, transaction?: Function }} deps
 */
export function createCompanyService({ store, authorizer, gate, audit, transaction }) {
  async function current() {
    const stored = await store.get(KEY);
    return { companies: stored?.value?.companies ?? [], version: stored?.version ?? 0 };
  }

  function validate({ code, cnpjRoot: root, name }, companies) {
    const errors = [];
    const cleanCode = normalizeText(String(code ?? ''));
    const digits = String(root ?? '').replace(/\D/g, '');
    const cleanName = normalizeText(String(name ?? ''));
    if (cleanCode === '' || cleanCode.length > MAX_COMPANY_CODE) {
      errors.push({ field: 'codigo', message: `Informe o código da empresa (até ${MAX_COMPANY_CODE} caracteres), o mesmo do cadastro.` });
    }

    if (!/^\d{8}$/.test(digits)) errors.push({ field: 'cnpjRaiz', message: 'Informe a raiz do CNPJ: os 8 primeiros dígitos.' });
    if (cleanName === '' || cleanName.length > MAX_COMPANY_NAME) {
      errors.push({ field: 'nome', message: `Informe o nome da empresa (até ${MAX_COMPANY_NAME} caracteres).` });
    }

    const others = companies.filter((company) => caseInsensitiveKey(company.code) !== caseInsensitiveKey(cleanCode));
    if (/^\d{8}$/.test(digits) && others.some((company) => company.cnpjRoot === digits)) {
      errors.push({ field: 'cnpjRaiz', message: 'Esta raiz de CNPJ já está em outra empresa.' });
    }

    if (errors.length > 0) {
      throw new ValidationError('invalid-company', errors[0].message, { field: errors[0].field, errors });
    }

    return { code: cleanCode, cnpjRoot: digits, name: cleanName };
  }

  return Object.freeze({
    /** Mapa raiz do CNPJ → código da empresa (para a checagem do eSocial; leitura interna). */
    async employerCodes() {
      return new Map((await current()).companies.map((company) => [company.cnpjRoot, company.code]));
    },

    async list(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      const { companies, version } = await current();
      return { companies, version, canEdit: await authorizer.can(identity, MODULE, 'edit') };
    },

    /** Lista no grid padrão (F38), com a versão e se pode editar (para o formulário da tela). */
    async grid(identity, entries) {
      const { companies, version, canEdit } = await this.list(identity);
      const columns = COMPANY_GRID.columns;
      const rows = companies.map((company) => ({ id: company.code, ...company }));
      const query = parseGridQuery(entries, columns, { defaultSort: COMPANY_GRID.defaultSort });
      return {
        columns,
        rows: pageOf(rows, { ...query, fields: columns.map((column) => column.field) }).map((row) => projectRow(row, columns)),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(rows, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        version,
        canEdit,
      };
    },

    async exportCsv(identity, entries, { now = new Date() } = {}) {
      const { companies } = await this.list(identity);
      const columns = COMPANY_GRID.columns;
      const rows = companies.map((company) => ({ id: company.code, ...company }));
      const query = parseGridQuery(entries, columns, { defaultSort: COMPANY_GRID.defaultSort, paged: false });
      const total = countMatching(rows, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const selected = pageOf(rows, { ...query, fields: columns.map((column) => column.field), offset: 0, limit: total });
      return {
        fileName: csvFileName(COMPANY_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield selected.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },

    /** Inclui ou altera uma empresa (pelo código). Vira pedido; o RH aprova. */
    async save(identity, input, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await current();
      if (before.version !== expectedVersion) throw new ConcurrencyError();
      const company = validate(input, before.companies);
      const existing = before.companies.find((item) => caseInsensitiveKey(item.code) === caseInsensitiveKey(company.code)) ?? null;
      if (existing && existing.cnpjRoot === company.cnpjRoot && existing.name === company.name) return { unchanged: true };
      const companies = [...before.companies.filter((item) => item !== existing), company].sort((a, b) => a.code.localeCompare(b.code));
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: MODULE,
          entityType: 'company',
          operation: existing ? 'update' : 'create',
          entityId: `company:${caseInsensitiveKey(company.code)}`,
          correlationId,
          approval,
          proposal: {
            label: `Empresa do grupo ${company.code}`,
            lockKey: KEY,
            before: existing,
            after: company,
            routing: { steps: [{ kind: 'hr' }] },
            replay: { action: 'save', args: { input, expectedVersion } },
          },
        },
        async () => {
          await store.save({ key: KEY, value: { companies }, active: true, version: before.version + 1 }, before.version);
          return { before: existing, after: company, result: { unchanged: false } };
        },
      );
    },
  });
}

/** Executor da fila (b1): reaplica a alteração aprovada como quem pediu. */
export const companyExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'save') return service.save(identity, args.input, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
