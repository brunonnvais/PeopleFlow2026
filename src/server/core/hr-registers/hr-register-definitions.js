// 1.1-B (36) — Cadastros do RH em lista: o que cada um guarda e como confere. Sem valores prontos no sistema: os itens são
// dados (o RH cria). Base: 46 (etiquetas de regime), 43 e 6.2 (tipos de feriado e feriados), 44 e 6.3 (tipos de efeito, só
// os campos [DEF]: nome, descrição e situação — os demais esperam a P-123). Quem mantém e aprova: P-125 (assunção).
import { ValidationError } from '../shared/errors.js';
import { MAX_TEXT_LENGTH, caseInsensitiveKey, foldedName, normalizeText } from '../shared/values.js';

export const HR_RECORD_ENTITY = 'hr-record';
const MAX_NAME = 100;
const MAX_DESCRIPTION = 500;
export const WEEKDAYS = Object.freeze(['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']);
export const SCOPE_LEVELS = Object.freeze({ empresa: 'Empresa', filial: 'Filial', local: 'Local' });

/** Dia da semana (6.2: "o dia da semana é calculado") de uma data aaaa-mm-dd. */
export const weekdayOf = (isoDate) => WEEKDAYS[new Date(`${isoDate}T12:00:00Z`).getUTCDay()];
export const formatIsoDate = (isoDate) => isoDate.split('-').reverse().join('/');

const fail = (errors) => {
  throw new ValidationError('invalid-hr-record', errors[0].message, { field: errors[0].field, errors });
};

function requiredName(value, errors, label = 'o nome', max = MAX_NAME) {
  const name = normalizeText(String(value ?? ''));
  if (name === '' || name.length > max) errors.push({ field: 'nome', message: `Informe ${label} (até ${max} caracteres).` });
  return name;
}

function isoDate(value, errors) {
  const text = String(value ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const date = match ? new Date(`${text}T12:00:00Z`) : null;
  if (!match || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    errors.push({ field: 'data', message: 'Informe uma data válida.' });
    return null;
  }

  return text;
}

/**
 * Definição de cada cadastro.
 * - module: o módulo da matriz (F35) que dá ver/editar.
 * - parse(input, refs): confere e normaliza a entrada; devolve { name, data }. refs = referências válidas (ex.: tipos ativos).
 * - uniqueKey(record): o que não pode repetir no cadastro (sem maiúsculas nem espaços nas pontas).
 * - present(record, refs): os campos para a tela, a lista, o pedido de aprovação e a trilha (sempre legíveis, nunca ids).
 */
export const HR_REGISTERS = Object.freeze({
  'regime-tags': Object.freeze({
    label: 'Etiquetas de regime de contratação',
    slug: 'etiquetas-regime',
    plural: 'etiquetas',
    singular: 'etiqueta',
    gender: 'f',
    module: 'regime-tags',
    feature: '46',
    note: 'O regime do colaborador vem só desta lista (46). CLT é o padrão e não tem etiqueta: não cadastre "CLT".',
    parse(input) {
      const errors = [];
      const name = requiredName(input.nome, errors);
      if (name && caseInsensitiveKey(name) === 'CLT') {
        errors.push({ field: 'nome', message: 'CLT é o padrão e não tem etiqueta (46): não precisa cadastrar.' });
      }

      if (errors.length > 0) fail(errors);
      return { name, data: {} };
    },
    uniqueKey: (record) => caseInsensitiveKey(record.name),
    fields: Object.freeze([{ key: 'name', label: 'Nome' }]),
    present: (record) => ({ name: record.name }),
  }),
  'holiday-types': Object.freeze({
    label: 'Tipos de feriado',
    slug: 'tipos-feriado',
    plural: 'tipos de feriado',
    singular: 'tipo de feriado',
    gender: 'm',
    module: 'holidays',
    feature: '43',
    note: 'Ex.: nacional, estadual, municipal, da empresa (6.2). Sem lista fixa no sistema.',
    parse(input) {
      const errors = [];
      const name = requiredName(input.nome, errors);
      if (errors.length > 0) fail(errors);
      return { name, data: {} };
    },
    uniqueKey: (record) => caseInsensitiveKey(record.name),
    fields: Object.freeze([{ key: 'name', label: 'Nome' }]),
    present: (record) => ({ name: record.name }),
  }),
  holidays: Object.freeze({
    label: 'Feriados',
    slug: 'feriados',
    plural: 'feriados',
    singular: 'feriado',
    gender: 'm',
    module: 'holidays',
    feature: '43',
    note: 'Feriado municipal vale só para o Local do município (6.2). Os dias emendados nascem da campanha da emenda (45).',
    /** refs: { holidayTypes: Map(id → {name, active}), scopes: { empresa|filial|local: Map(code → label) } } */
    parse(input, refs) {
      const errors = [];
      const name = requiredName(input.nome, errors);
      const date = isoDate(input.data, errors);
      const typeId = String(input.tipo ?? '');
      const type = refs.holidayTypes.get(typeId);
      if (!type || !type.active) errors.push({ field: 'tipo', message: 'Escolha um tipo de feriado ativo.' });
      const scopeLevel = String(input.abrangencia ?? '');
      const scopeCode = String(input.abrangenciaCodigo ?? '').trim();
      if (!Object.hasOwn(SCOPE_LEVELS, scopeLevel)) {
        errors.push({ field: 'abrangencia', message: 'Escolha a abrangência: empresa, filial ou Local.' });
      } else if (!refs.scopes[scopeLevel].has(scopeCode)) {
        errors.push({
          field: 'abrangenciaCodigo',
          message: `Escolha ${scopeLevel === 'empresa' ? 'a empresa' : scopeLevel === 'filial' ? 'a filial' : 'o Local'} entre os da cópia dos centros de custo.`,
        });
      }

      if (errors.length > 0) fail(errors);
      return { name, data: { date, typeId, scopeLevel, scopeCode } };
    },
    uniqueKey: (record) => [caseInsensitiveKey(record.name), record.data.date, record.data.scopeLevel, record.data.scopeCode].join('|'),
    fields: Object.freeze([
      { key: 'name', label: 'Nome' },
      { key: 'date', label: 'Data' },
      { key: 'weekday', label: 'Dia da semana' },
      { key: 'type', label: 'Tipo' },
      { key: 'scope', label: 'Abrangência' },
    ]),
    present: (record, refs) => ({
      name: record.name,
      date: formatIsoDate(record.data.date),
      weekday: weekdayOf(record.data.date),
      type: refs.holidayTypes.get(record.data.typeId)?.name ?? '(tipo removido)',
      scope: `${SCOPE_LEVELS[record.data.scopeLevel]} ${refs.scopes[record.data.scopeLevel]?.get(record.data.scopeCode) ?? record.data.scopeCode}`,
    }),
  }),
  'effect-types': Object.freeze({
    label: 'Tipos de efeito da emenda',
    slug: 'tipos-efeito',
    plural: 'tipos de efeito',
    singular: 'tipo de efeito',
    gender: 'm',
    module: 'effect-types',
    feature: '44',
    note: 'Por enquanto só nome, descrição e situação. Os campos do efeito (gera falta, desconta VA/VT, debita férias, exige compensação) foram confirmados pelo Tadeu em 19/10 (P-123), sem o Jurídico, e entram com a emenda de feriados (45), no pacote do teste de 09/11.',
    parse(input) {
      const errors = [];
      const name = requiredName(input.nome, errors);
      const description = normalizeText(String(input.descricao ?? ''));
      if (description.length > MAX_DESCRIPTION) {
        errors.push({ field: 'descricao', message: `A descrição tem até ${MAX_DESCRIPTION} caracteres.` });
      }

      if (errors.length > 0) fail(errors);
      return { name, data: { description } };
    },
    uniqueKey: (record) => caseInsensitiveKey(record.name),
    fields: Object.freeze([
      { key: 'name', label: 'Nome' },
      { key: 'description', label: 'Descrição' },
    ]),
    present: (record) => ({ name: record.name, description: record.data.description || '' }),
  }),
  // 1.1-A10 (M-06, Meire 19/10; plano 1.1-de-para-centros-de-custo.md): DE → PARA "Departamento do Alterdata (nome) →
  // centro de custo do Vértice (código)". O DP mantém, o RH aprova pela fila (Q2). A chave é o nome normalizado (M-01).
  'cost-center-mappings': Object.freeze({
    label: 'DE → PARA de centros de custo',
    slug: 'de-para-centros-custo',
    plural: 'correspondências',
    singular: 'correspondência',
    gender: 'f',
    module: 'cost-center-mapping',
    feature: '03',
    note: 'Departamento do Alterdata (o nome, como vem na folha) → centro de custo do Vértice (ativo na cópia). Na carga dos colaboradores, o Departamento é convertido por esta lista; sem correspondência, o colaborador entra sem centro de custo e aparece em Pendências (DP-5). Acento, maiúsculas e espaços não criam outro Departamento.',
    /** refs: { costCenters: Map(código normalizado → { code, description }) } — só os ATIVOS da cópia */
    parse(input, refs) {
      const errors = [];
      // o mesmo limite do Departamento no cadastro do colaborador (revisão da A10)
      const name = requiredName(input.nome, errors, 'o Departamento do Alterdata', MAX_TEXT_LENGTH);
      const wanted = caseInsensitiveKey(normalizeText(String(input.centroCusto ?? '')));
      const center = refs.costCenters.get(wanted);
      if (!center) errors.push({ field: 'centroCusto', message: 'Escolha um centro de custo ativo da cópia do Vértice.' });
      if (errors.length > 0) fail(errors);
      return { name, data: { costCenter: center.code } };
    },
    uniqueKey: (record) => foldedName(record.name),
    fields: Object.freeze([
      { key: 'name', label: 'Departamento (Alterdata)' },
      { key: 'costCenter', label: 'Centro de custo (Vértice)' },
    ]),
    present: (record, refs) => ({
      name: record.name,
      costCenter: refs.costCenters?.get(caseInsensitiveKey(record.data.costCenter))?.label ?? record.data.costCenter,
    }),
  }),
});

export const isHrRegister = (register) => typeof register === 'string' && Object.hasOwn(HR_REGISTERS, register);
/** Endereço em português (QA da B) → nome interno do cadastro, ou null. */
export const registerOfSlug = (slug) => Object.entries(HR_REGISTERS).find(([, definition]) => definition.slug === slug)?.[0] ?? null;
/** Módulos da matriz que têm cadastros do RH (para registrar o executor da fila e apresentar o pedido). */
export const HR_REGISTER_MODULES = Object.freeze([...new Set(Object.values(HR_REGISTERS).map((definition) => definition.module))]);
