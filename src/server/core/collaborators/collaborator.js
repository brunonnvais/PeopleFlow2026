// F39 — Modelo do colaborador. F39 [DEF]: "matrícula, admissão, função, vínculo e unidade" (o vínculo virou o regime das
// etiquetas do RH, 46 — entrega B da 1.1); situações "ativo, afastado,
// desligado". v2.4 (39, 6.8 C2, D55): também CPF (guardado, com acesso restrito), código da empresa, nome, centro de custo,
// departamento e turno; chave de ligação CPF + código da empresa. Campos novos obrigatórios: P-84 ([ASSUNÇÃO FUNCIONAL
// TEMPORÁRIA]). Texto gravado como está, normalizado só nos espaços (D24). O CPF é guardado só com os 11 dígitos.
import { PendingDecisionError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, cpfDigits, isValidCpf, normalizeText, parseDate, MAX_TEXT_LENGTH } from '../shared/values.js';
import { JOB_LEVELS, parseMoney } from '../job-titles/job-title-definitions.js';

/** 1.1-B (46): CLT é o padrão e não tem etiqueta; o nome da etiqueta tem até 100 caracteres (cadastro do RH). */
export const CLT = 'CLT';
export const REGIME_NAME_MAX = 100;

/**
 * 1.1-F2 (AA-15: "só PJ e Terceiro") — [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] PJ e Terceiro reconhecidos pelo NOME da etiqueta de
 * regime, sem diferenciar maiúsculas e acentos: as etiquetas não têm outro atributo (plano 1.1-F2, seção 1).
 */
export const PROVIDER_REGIMES = Object.freeze(['PJ', 'Terceiro']);
const plainKey = (value) =>
  caseInsensitiveKey(
    String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''),
  );
export const acceptsProvider = (regime) => PROVIDER_REGIMES.some((name) => plainKey(name) === plainKey(regime));

/** [DECISÃO TÉCNICA] tamanho máximo do código da empresa (formato do Alterdata não informado). */
export const MAX_COMPANY_CODE_LENGTH = 20;

/**
 * Chave de ligação do colaborador (v2.4, D55 [DEF]): CPF + código da empresa — a mesma pessoa pode ter vínculo nas duas
 * empresas. Comparada sem diferenciar maiúsculas no código da empresa (collation da chave no banco).
 */
export const collaboratorKey = (data) => `${data.cpf}|${data.companyCode}`;

/**
 * 1.2.2 (revisão de 07/11, item 2.5; P-62 e P-32): a matrícula é única DENTRO da empresa — sem diferenciar maiúsculas
 * nem espaços nas pontas (P-62); a mesma matrícula pode existir nas duas empresas (P-32). Chave de comparação, nunca gravada.
 */
export const registrationKey = (data) =>
  `${caseInsensitiveKey(String(data.companyCode ?? '').trim())}|${caseInsensitiveKey(String(data.registration ?? '').trim())}`;

/**
 * Conflitos de matrícula numa lista de colaboradores (a carga, ou a base já gravada): grupos com a mesma empresa e
 * matrícula e MAIS DE UM CPF. Devolve [{ key, members: [...] }]; a mesma pessoa repetida (mesmo CPF) não é conflito aqui.
 * @param {{ cpf: string, companyCode: string, registration: string }[]} people
 */
export function registrationConflicts(people) {
  const groups = new Map();
  for (const person of people) {
    const key = registrationKey(person);
    groups.set(key, [...(groups.get(key) ?? []), person]);
  }

  return [...groups.entries()]
    .filter(([, members]) => new Set(members.map((person) => person.cpf)).size > 1)
    .map(([key, members]) => ({ key, members }));
}

/** Situações oficiais (F39 [DEF]) com rótulo pt-BR. */
export const COLLABORATOR_STATUS = Object.freeze({ active: 'ativo', 'on-leave': 'afastado', terminated: 'desligado' });

/** Campos do cadastro mínimo (rótulos pt-BR usados nas mensagens). */
export const COLLABORATOR_FIELDS = Object.freeze({
  cpf: 'cpf',
  companyCode: 'empresa',
  name: 'nome',
  registration: 'matrícula',
  admissionDate: 'admissão',
  jobFunction: 'função',
  level: 'nível', // 1.1-C2 (Q-T5): Júnior, Pleno, Sênior ou vazio (separado da função, P-115)
  employmentType: 'regime', // 1.1-B (46): regime de contratação — CLT ou uma etiqueta do RH (antes "vínculo", texto livre)
  costCenter: 'centro de custo',
  department: 'departamento',
  shift: 'turno',
  unit: 'unidade',
  // 1.1-F2 (AA-13, AA-15): empresa prestadora — opcional, só para PJ e Terceiro
  provider: 'prestadora',
  status: 'situação',
  // 1.1-A6 (Q-T3): salário vindo da carga da folha — só pela carga (sem fluxos de mudança até o aceite, D1); visto só com
  // "Salário × ver", cada visualização na trilha (P-105); campo sensível na auditoria.
  salary: 'salário',
});

/**
 * Ponto (Bruno, 11/12): "Dispensado de registro de ponto" (sim/não). Fica fora dos campos do cadastro: não entra pela edição
 * comum nem pela carga. Só muda pelo caso de uso próprio, com a permissão "Dispensa de registro de ponto × editar" (RH e DP
 * nas sementes), o portão D10 e a trilha (quem mudou e quando). Dispensado nunca gera falta nem "sem marcação"; no painel e
 * nos relatórios aparece como "Dispensado".
 */
export const TIME_CLOCK_EXEMPT_FIELD = 'timeClockExempt';
export const TIME_CLOCK_EXEMPTION_MODULE = 'time-clock-exemption';
export const TIME_CLOCK_EXEMPT_LABEL = 'Dispensado de registro de ponto';
export const EXEMPT_SHORT_LABEL = 'Dispensado';
export const isTimeClockExempt = (record) => record?.[TIME_CLOCK_EXEMPT_FIELD] === true;

/** 1.1-A6: o salário não é editado nem digitado na tela; só a carga o grava. */
export const SALARY_FIELD = 'salary';

/** Mensagens em linguagem simples, pelo rótulo do campo (QA de 09/10/2026). Nunca repetem o valor recebido (P4). */
const MESSAGES = Object.freeze({
  cpf: { required: 'Informe o CPF.', invalid: 'O CPF não é válido (11 dígitos, com ou sem pontuação).' },
  companyCode: { required: 'Informe o código da empresa.', tooLong: 'O código da empresa pode ter no máximo 20 caracteres.' },
  name: { required: 'Informe o nome.', tooLong: 'O nome pode ter no máximo 200 caracteres.' },
  costCenter: { required: 'Informe o centro de custo.', tooLong: 'O centro de custo pode ter no máximo 200 caracteres.' },
  department: { required: 'Informe o departamento.', tooLong: 'O departamento pode ter no máximo 200 caracteres.' },
  shift: { required: 'Informe o turno.', tooLong: 'O turno pode ter no máximo 200 caracteres.' },
  registration: { required: 'Informe a matrícula.', tooLong: 'A matrícula pode ter no máximo 200 caracteres.' },
  admissionDate: { required: 'Informe a data de admissão.', invalid: 'A data de admissão não é válida (use dd/mm/aaaa).' },
  jobFunction: { required: 'Informe a função.', tooLong: 'A função pode ter no máximo 200 caracteres.' },
  level: { invalid: 'Nível: escolha Júnior, Pleno, Sênior ou deixe em branco.' },
  employmentType: { required: 'Informe o regime de contratação.', tooLong: 'O regime pode ter no máximo 100 caracteres.' },
  unit: { required: 'Informe a unidade.', tooLong: 'A unidade pode ter no máximo 200 caracteres.' },
  provider: { tooLong: 'A prestadora pode ter no máximo 200 caracteres.', regime: 'Prestadora só para PJ e Terceiro.' },
  status: { invalid: 'Situação inválida (use ativo, afastado ou desligado).' },
  salary: { invalid: 'O salário não é válido (valor em reais, com até 2 casas decimais, ex.: 4.500,00).' },
});

/**
 * Valida e normaliza os dados do cadastro mínimo. Confere TODOS os campos e, se houver erro, lança um ValidationError
 * com o primeiro erro (code/message/field, como antes) e a lista completa em details.errors — a tela mostra todos de uma vez.
 * @param {Record<string, unknown>} input
 * @param {{ unitRequired: boolean, costCenterOptional?: boolean, providerRule?: boolean }} policy unidade obrigatória ou pendente
 *   (P-33, P-34); providerRule: confere "prestadora só para PJ e Terceiro" (1.1-F2)
 */
export function buildCollaboratorData(input, { unitRequired, costCenterOptional = false, providerRule = true }) {
  for (const field of Object.keys(input)) {
    if (!Object.hasOwn(COLLABORATOR_FIELDS, field)) {
      // Campo fora do cadastro (lista permitida): não é aceito nem gravado.
      throw new ValidationError('unknown-field', 'Campo não pertence ao cadastro de colaboradores.', { field });
    }
  }

  const errors = [];
  const fail = (key, code, message) => errors.push({ field: COLLABORATOR_FIELDS[key], code, message });

  const text = (key, { required, max = MAX_TEXT_LENGTH }) => {
    const value = normalizeText(input[key] ?? '');
    if (typeof value !== 'string' || value === '') {
      if (required || typeof value !== 'string') fail(key, 'required', MESSAGES[key].required);
      return null;
    }

    if (value.length > max) {
      fail(key, 'too-long', MESSAGES[key].tooLong);
      return null;
    }

    return value;
  };

  let cpf = null;
  const rawCpf = typeof input.cpf === 'string' ? input.cpf.trim() : input.cpf;
  if (rawCpf === undefined || rawCpf === null || rawCpf === '') {
    fail('cpf', 'required', MESSAGES.cpf.required);
  } else if (typeof rawCpf !== 'string' || !isValidCpf(rawCpf)) {
    fail('cpf', 'invalid-cpf', MESSAGES.cpf.invalid);
  } else {
    cpf = cpfDigits(rawCpf);
  }

  const companyCode = text('companyCode', { required: true, max: MAX_COMPANY_CODE_LENGTH });
  const name = text('name', { required: true });
  const registration = text('registration', { required: true });
  const rawDate = typeof input.admissionDate === 'string' ? input.admissionDate.trim() : input.admissionDate;
  let admissionDate = null;
  if (rawDate === undefined || rawDate === null || rawDate === '') {
    fail('admissionDate', 'required', MESSAGES.admissionDate.required);
  } else {
    admissionDate = parseDate(rawDate);
    if (!admissionDate) fail('admissionDate', 'invalid-date', MESSAGES.admissionDate.invalid);
  }

  const jobFunction = text('jobFunction', { required: true });
  // 1.1-C2 (Q-T5): nível opcional, um dos níveis do cargo (P-115); vazio = sem nível.
  const levelText = normalizeText(String(input.level ?? ''));
  const level =
    levelText === '' ? null : (JOB_LEVELS.find((option) => caseInsensitiveKey(option) === caseInsensitiveKey(levelText)) ?? undefined);
  if (level === undefined) fail('level', 'invalid-level', MESSAGES.level.invalid);
  // 1.1-B (46): vazio = CLT, o padrão. O nome é conferido contra as etiquetas ativas no serviço (regime "sem segunda fonte").
  const employmentType = text('employmentType', { required: false, max: REGIME_NAME_MAX }) ?? CLT;
  // 1.1-A10 (R-a, Q5): só a carga inicial grava sem centro de custo (Departamento sem correspondência no DE → PARA).
  const costCenter = text('costCenter', { required: !costCenterOptional });
  const department = text('department', { required: true });
  const shift = text('shift', { required: true });
  const unit = text('unit', { required: unitRequired });
  // 1.1-F2: prestadora opcional; preenchida, só com o regime PJ ou Terceiro
  const provider = text('provider', { required: false });
  // revisão: providerRule = false quando nem a prestadora nem o regime mudam (etiqueta renomeada não trava outras edições)
  if (providerRule && provider && !acceptsProvider(employmentType)) fail('provider', 'provider-regime', MESSAGES.provider.regime);
  // 1.1-A6: salário opcional (vazio = sem salário), como no F8 (1.234,56 ou número). Nunca repete o valor na mensagem.
  const moneyErrors = [];
  const salary = parseMoney(input.salary ?? null, 'salary', 'Salário', moneyErrors);
  if (moneyErrors.length > 0) fail('salary', 'invalid-salary', MESSAGES.salary.invalid);
  const status = input.status ?? 'active';
  if (typeof status !== 'string' || !Object.hasOwn(COLLABORATOR_STATUS, status)) {
    fail('status', 'invalid-status', MESSAGES.status.invalid);
  }

  if (errors.length > 0) {
    const [first] = errors;
    throw new ValidationError(first.code, first.message, { field: first.field, errors });
  }

  return {
    cpf,
    companyCode,
    name,
    registration,
    admissionDate,
    jobFunction,
    level: level ?? null,
    employmentType,
    costCenter,
    department,
    shift,
    unit,
    provider,
    status,
    salary,
  };
}

/** Situação inicial do cadastro: ativo ou afastado. Cadastro já desligado depende de P-37. */
export function assertInitialStatus(status) {
  if (status === 'terminated') {
    throw new PendingDecisionError('initial-terminated-pending', 'Cadastro já como desligado depende de decisão (P-37).', 'P-37');
  }
}

/**
 * Transições de situação pela edição.
 * - ativo ↔ afastado: [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (P-37).
 * - → desligado: só pelo caso de uso "desligar" (F39 [DEF]).
 * - desligado → outra situação (readmissão): pendente (P-37).
 */
export function assertEditTransition(from, to) {
  if (from === to) {
    return;
  }

  if (from === 'terminated') {
    throw new PendingDecisionError(
      'readmission-pending',
      'Alterar a situação de um colaborador desligado depende de decisão (P-37).',
      'P-37',
    );
  }

  if (to === 'terminated') {
    throw new ValidationError('use-terminate', 'Use a ação "desligar" para desligar o colaborador.', { field: 'situação' });
  }
}
