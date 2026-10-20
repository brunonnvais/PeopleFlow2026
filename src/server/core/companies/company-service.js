// b8 (D55; P-107) — "Empresas do grupo": código da empresa (o mesmo do cadastro e da carga) × nome × inscrições. Liga o XML
// do eSocial ao cadastro pela chave CPF + código da empresa. 1.1-A14 (P-141, M-05): como no eSocial, EMPREGADOR (raiz do
// CNPJ ou CPF da pessoa física) e ESTABELECIMENTO (CNPJ completo, ou CAEPF do empregador pessoa física, ou nenhum); a raiz
// deixa de ser única (matriz e filial), o estabelecimento é único. O CPF do empregador é dado pessoal: sempre mascarado na
// lista, no CSV e no pedido, e campo sensível na trilha.
// O DP mantém; toda alteração passa pela dupla checagem (RH aprova — D51, "o resto"). Os valores reais dependem da Meire
// (P-107). Guardado no repositório da parametrização (F36), chave "companies.registry", com versão e trilha.
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { cpfDigits } from '../shared/values.js';
import { cnpjChars, describeCompany, isValidCaepf, isValidCnpj, isValidCpf, normalizeCompany } from './inscriptions.js';

/** QA do b8: a lista segue o padrão (F38): busca, filtros, ordenação e CSV, em memória (poucas empresas). */
export const COMPANY_GRID = defineGrid({
  id: 'empresas-do-grupo',
  columns: [
    { key: 'codigo', label: 'Código', type: 'text', field: 'code', filter: true, searchable: true, principal: true },
    { key: 'nome', label: 'Nome', type: 'text', field: 'name', filter: true, searchable: true },
    // 1.1-A14: as colunas já trazem o texto da tela (o CPF do empregador mascarado); nunca o número do CPF.
    { key: 'empregador', label: 'Empregador', type: 'text', field: 'employerText', filter: true, searchable: true, nowrap: true },
    {
      key: 'estabelecimento',
      label: 'Estabelecimento',
      type: 'text',
      field: 'establishmentText',
      filter: true,
      searchable: true,
      nowrap: true,
    },
    { key: 'situacao', label: 'Situação', type: 'text', field: 'statusText', filter: true, searchable: false },
  ],
  defaultSort: { key: 'codigo', direction: 'asc' },
});

const MODULE = 'companies';
const KEY = 'companies.registry';
export const MAX_COMPANY_CODE = 20;
export const MAX_COMPANY_NAME = 100;

/**
 * @param {{ store: { get(key: string): Promise<object|null>, save(record: object, expectedVersion: number): Promise<void> },
 *           authorizer: object, gate: object, audit: object, transaction?: Function }} deps
 */
export function createCompanyService({ store, authorizer, gate, audit, transaction }) {
  async function current() {
    const stored = await store.get(KEY);
    return { companies: stored?.value?.companies ?? [], version: stored?.version ?? 0 };
  }

  /**
   * 1.1-A14: tipo do empregador "cnpj" (CNPJ completo do estabelecimento; a raiz vem dele) ou "cpf" (CPF do empregador e,
   * opcional, o CAEPF do estabelecimento). Mensagens nunca repetem o número.
   */
  function validate({ code, name, employerType, cnpj, cpf, caepf }, companies) {
    const errors = [];
    const cleanCode = normalizeText(String(code ?? ''));
    const cleanName = normalizeText(String(name ?? ''));
    if (cleanCode === '' || cleanCode.length > MAX_COMPANY_CODE) {
      errors.push({ field: 'codigo', message: `Informe o código da empresa (até ${MAX_COMPANY_CODE} caracteres), o mesmo do cadastro.` });
    }

    if (cleanName === '' || cleanName.length > MAX_COMPANY_NAME) {
      errors.push({ field: 'nome', message: `Informe o nome da empresa (até ${MAX_COMPANY_NAME} caracteres).` });
    }

    let company = null;
    const digits = (value) => String(value ?? '').replace(/\D/g, '');
    if (employerType === 'cnpj') {
      if (!isValidCnpj(cnpj)) {
        errors.push({
          field: 'cnpj',
          message:
            'Informe o CNPJ completo do estabelecimento (14 caracteres: letras ou números, os 2 últimos números; dígitos verificadores corretos).',
        });
      } else {
        const full = cnpjChars(cnpj); // 1.1-A15: com letras, em maiúsculas
        company = { cnpjRoot: full.slice(0, 8), employerCpf: null, establishmentType: 'cnpj', establishment: full };
      }
    } else if (employerType === 'cpf') {
      const hasCaepf = digits(caepf) !== '';
      if (!isValidCpf(String(cpf ?? '').trim())) {
        errors.push({
          field: 'cpf',
          message: 'Informe o CPF do empregador pessoa física (11 dígitos, com dígitos verificadores corretos).',
        });
      }

      if (hasCaepf && !isValidCaepf(caepf)) {
        errors.push({
          field: 'caepf',
          message: 'O CAEPF não é válido (14 dígitos, com dígitos verificadores corretos); deixe em branco se não houver.',
        });
      }

      if (errors.every((error) => error.field !== 'cpf' && error.field !== 'caepf')) {
        company = {
          cnpjRoot: null,
          employerCpf: cpfDigits(cpf),
          establishmentType: hasCaepf ? 'caepf' : null,
          establishment: hasCaepf ? digits(caepf) : null,
        };
      }
    } else {
      errors.push({ field: 'tipoEmpregador', message: 'Escolha o tipo do empregador: pessoa jurídica (CNPJ) ou pessoa física (CPF).' });
    }

    const others = companies.map(normalizeCompany).filter((item) => caseInsensitiveKey(item.code) !== caseInsensitiveKey(cleanCode));
    if (
      company?.establishment &&
      others.some((item) => item.establishmentType === company.establishmentType && item.establishment === company.establishment)
    ) {
      errors.push({
        field: company.establishmentType === 'cnpj' ? 'cnpj' : 'caepf',
        message: 'Este estabelecimento já está em outra empresa.',
      });
    }

    // Empregador pessoa física sem CAEPF: o CPF identifica a empresa sozinho, então não pode estar em outro código.
    if (company?.employerCpf && company.establishment === null && others.some((item) => item.employerCpf === company.employerCpf)) {
      errors.push({ field: 'cpf', message: 'Este empregador já está em outra empresa: informe o CAEPF de cada estabelecimento.' });
    }

    if (errors.length > 0) {
      throw new ValidationError('invalid-company', errors[0].message, { field: errors[0].field, errors });
    }

    return { code: cleanCode, name: cleanName, ...company };
  }

  /** Linha da lista/CSV: só textos de tela (o CPF do empregador mascarado). */
  const rowOf = (company) => {
    const { employer, establishment, status } = describeCompany(company);
    return {
      id: company.code,
      code: company.code,
      name: company.name,
      employerText: employer,
      establishmentText: establishment,
      statusText: status,
    };
  };
  const sameCompany = (a, b) => JSON.stringify(normalizeCompany(a)) === JSON.stringify(normalizeCompany(b));

  return Object.freeze({
    /** 1.1-A14: as empresas normalizadas (para a checagem do eSocial casar pelo estabelecimento; leitura interna). */
    async registry() {
      return (await current()).companies.map(normalizeCompany);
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
      const rows = companies.map(rowOf);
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
      const rows = companies.map(rowOf);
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

    /**
     * Inclui ou altera uma empresa (pelo código). Vira pedido; o RH aprova. QA da A14: a trava de pedido pendente é POR
     * CÓDIGO (matriz e filial podem ser pedidas uma atrás da outra); na aprovação, a mudança daquele código é aplicada sobre
     * a lista atual, desde que aquele código não tenha mudado desde o pedido (`expectedBefore`), e a validação é refeita
     * contra a lista atual (ex.: o mesmo estabelecimento pedido em dois códigos — o segundo é recusado).
     */
    async save(identity, input, expectedVersion, correlationId, { approval, expectedBefore } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await current();
      const replaying = approval && expectedBefore !== undefined;
      if (!replaying && before.version !== expectedVersion) throw new ConcurrencyError();
      const company = validate(input, before.companies);
      const existing = before.companies.find((item) => caseInsensitiveKey(item.code) === caseInsensitiveKey(company.code)) ?? null;
      if (replaying && (existing === null) !== (expectedBefore === null)) throw new ConcurrencyError();
      if (replaying && existing && !sameCompany(existing, expectedBefore)) throw new ConcurrencyError();
      if (existing && sameCompany(existing, company)) return { unchanged: true };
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
          sensitiveFields: ['employerCpf'], // 1.1-A14: o CPF do empregador pessoa física (dado pessoal)
          proposal: {
            label: `Empresa do grupo ${company.code}`,
            lockKey: `${KEY}:${caseInsensitiveKey(company.code)}`, // QA da A14: um pedido pendente por código, não pela lista
            before: existing,
            after: company,
            routing: { steps: [{ kind: 'hr' }] },
            replay: { action: 'save', args: { input, expectedVersion, expectedBefore: existing ? normalizeCompany(existing) : null } },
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
  if (action === 'save') {
    // Pedidos de antes da correção (sem expectedBefore) continuam conferindo a versão da lista.
    return service.save(identity, args.input, args.expectedVersion, request.correlationId, {
      approval,
      expectedBefore: args.expectedBefore,
    });
  }

  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
