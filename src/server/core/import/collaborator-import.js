// F40 × F39 — Leiaute e destino da importação do cadastro de colaboradores.
// Colunas = campos do cadastro (v2.4, 6.8 C2: CPF, código da empresa, matrícula, nome, admissão, função, centro de custo,
// departamento e turno; regime (antes vínculo, 46) opcional; unidade e situação opcionais). O CPF é gravado (39) e, com o código da empresa,
// forma a chave (D55). Demais colunas são ignoradas e listadas.
import { COLLABORATOR_FIELDS, COLLABORATOR_STATUS, registrationKey } from '../collaborators/collaborator.js';
import { ValidationError } from '../shared/errors.js';
import { COST_CENTER_OUTSIDE_COPY_WARNING } from './import-engine.js';
import { caseInsensitiveKey, comparableText, foldedName } from '../shared/values.js';
import { levelFromSuffix } from '../job-titles/job-title-definitions.js';

/** 1.1-A10 (DP-5): Departamento do Alterdata sem correspondência — a linha entra sem centro de custo e vira pendência. */
export const DEPARTMENT_WITHOUT_MAPPING_WARNING =
  'Departamento do Alterdata sem correspondência no DE → PARA: o colaborador entra sem centro de custo e aparece em Pendências para o RH completar.';

// header = nome a escrever no cabeçalho; label = descrição na mensagem quando diferente; aliases = outros nomes aceitos.
// A comparação ignora maiúsculas, acentos, "_", espaço, ponto, hífen e "de/da/do" (headerKey, import-engine.js).
export const COLLABORATOR_LAYOUT = Object.freeze({
  name: 'colaboradores-cadastro-minimo',
  columns: Object.freeze([
    { key: 'cpf', header: 'cpf', required: true, type: 'cpf', scramble: 'cpf' }, // 1.1-A5: embaralhado com dado real (P-112)
    {
      key: 'companyCode',
      header: 'empresa',
      label: 'código da empresa',
      aliases: ['código da empresa', 'cód. empresa'],
      required: true,
      type: 'text',
      keepsLeadingZeros: true, // 1.2.2 (P-62)
    },
    { key: 'registration', header: 'matrícula', required: true, type: 'text', keepsLeadingZeros: true }, // 1.2.2 (P-62)
    { key: 'name', header: 'nome', required: true, type: 'text' },
    { key: 'admissionDate', header: 'admissão', aliases: ['data de admissão'], required: true, type: 'date' },
    { key: 'jobFunction', header: 'função', required: true, type: 'text' },
    // 1.1-C2 (C2-b): opcional; sem ela (ou vazia), o nível vem do sufixo da função (M-02)
    { key: 'level', header: 'nível', required: false, type: 'text' },
    // 1.1-B (46; P-126 assunção): regime = CLT (vazio ou "CLT") ou o nome de uma etiqueta ativa do RH; C2 não lista a coluna.
    {
      key: 'employmentType',
      header: 'vínculo',
      label: 'regime (vínculo)',
      aliases: ['regime', 'regime de contratação'],
      required: false,
      type: 'text',
    },
    // 1.1-A10 (DP-4): opcional — vazio (ou sem a coluna, como no relatório do Alterdata), vem do Departamento pelo DE → PARA.
    { key: 'costCenter', header: 'centro de custo', required: false, type: 'text' },
    { key: 'department', header: 'departamento', required: true, type: 'text' },
    { key: 'shift', header: 'turno', required: true, type: 'text' },
    // Unidade: a coluna pode faltar no relatório disponível (P-33); a obrigatoriedade do valor é a política do F39 (P-34).
    { key: 'unit', header: 'unidade', required: false, type: 'text' },
    // 1.1-F2 (AA-13, AA-15): empresa prestadora, opcional; só com o regime PJ ou Terceiro (erro na linha, pela regra do F39)
    { key: 'provider', header: 'prestadora', required: false, type: 'text' },
    { key: 'status', header: 'situação', required: false, type: 'text' },
    // 1.1-A6 (Q-T3): salário da folha, opcional; embaralhado com dado real (P-112, variante A).
    { key: 'salary', header: 'salário', aliases: ['salário base'], required: false, type: 'money', scramble: 'salary' },
  ]),
});

const STATUS_BY_LABEL = new Map(Object.entries(COLLABORATOR_STATUS).map(([key, label]) => [comparableText(label), key]));

/**
 * @param {ReturnType<typeof import('../collaborators/collaborator-service.js').createCollaboratorService>} collaborators
 * @param {{ keyLabel?: string, keyField?: string, departmentMappings?: () => Promise<Map<string, string>> }} [options]
 *   departmentMappings (1.1-A10): o DE → PARA ativo (Departamento normalizado → código do Vértice).
 *   Pela política de TESTE chave = matrícula (P-24):
 *   keyLabel "Matrícula" (nome da chave nas mensagens; sem ele, "Chave") e keyField "registration" (coluna do leiaute que
 *   forma a chave: vai na coluna do relatório e permite dizer "com outra grafia").
 */
/**
 * Campos que só contam quando a linha os traz (1.1-A6: salário; revisão da 1.1-F2: prestadora) — reenviar um arquivo sem a
 * coluna não vira "dados diferentes" de quem já tem o valor no cadastro.
 */
const OPTIONAL_IN_FILE = Object.freeze(['salary', 'provider']);

export function createCollaboratorImportTarget(collaborators, { keyLabel, keyField, departmentMappings = async () => new Map() } = {}) {
  let regimes = new Map(); // etiquetas ativas, carregadas por prepare() antes das linhas
  let costCenters = new Map(); // QA da C: códigos ativos da cópia dos centros de custo, carregados por prepare()
  let mappings = new Map(); // 1.1-A10: DE → PARA ativo, carregado por prepare()
  let companies = new Map(); // 1.2.2: códigos de "Empresas do grupo", carregados por prepare()
  const fieldsOnly = (data) => Object.fromEntries(Object.keys(COLLABORATOR_FIELDS).map((field) => [field, data[field] ?? null]));
  // 1.1-A10 (revisão; DP-7): o centro de custo vindo do DE → PARA não é dado do arquivo — reenviar a mesma planilha depois de
  // a pendência ser resolvida (ou de a tabela mudar) continua "já cadastrado, igual"; o cadastro é corrigido pela fila.
  const compared = (field, data) =>
    (field !== 'costCenter' || data.costCenterOrigin === undefined) && (field !== 'level' || data.levelOrigin === undefined);
  const blank = (value) => String(value ?? '').trim() === '';
  /**
   * 1.1-carga-cc (Bruno, 11/11): o centro de custo do DE → PARA preenche o cadastro que está SEM centro de custo (como a P-139
   * faz com o salário). Já preenchido — igual ou diferente — nunca é substituído (continua "já cadastrado, igual").
   */
  const fillsCostCenter = (existing, data) =>
    existing.status !== 'terminated' &&
    data.costCenterOrigin === 'department-mapping' &&
    !blank(data.costCenter) &&
    blank(existing.costCenter);
  /** P-139: cadastrado sem salário × arquivo com salário. */
  const fillsSalary = (existing, data) =>
    existing.status !== 'terminated' && (existing.salary ?? null) === null && (data.salary ?? null) !== null;
  return Object.freeze({
    module: 'collaborators',
    keyLabel,
    keyField,

    /** Chave de um cadastro já gravado (para saber se a do arquivo só difere na grafia). */
    keyOf: (existing) => collaborators.keyOf(existing),

    /** Repetição dentro do arquivo com a regra do banco: sem diferenciar maiúsculas, acentos diferenciados (R1). */
    comparableKey: caseInsensitiveKey,

    otherSpellingMessage: `${keyLabel ?? 'Chave'} já cadastrada com outra grafia (maiúsculas/minúsculas).`,

    /**
     * 1.2.2 (revisão de 07/11, item 2.5; P-62): além da chave CPF + empresa, a matrícula não se repete na mesma empresa.
     * No arquivo: todas as linhas com a mesma empresa + matrícula e CPFs diferentes vão para o relatório de erros.
     */
    uniqueWithin: Object.freeze([
      {
        keyOf: registrationKey,
        identityOf: (data) => data.cpf, // o mesmo CPF repetido já é "chave repetida"
        column: 'matrícula',
        code: 'duplicate-registration-in-file',
        message: (lines) => `Matrícula repetida na mesma empresa, com outro CPF (linhas ${lines}).`,
      },
    ]),

    /** 1.2.2: contra a base — matrícula já usada por OUTRO CPF na mesma empresa (lido uma vez por conferência). */
    async conflictChecker() {
      const index = (await collaborators.registrationIndex?.()) ?? new Map();
      return (data) =>
        [...(index.get(registrationKey(data)) ?? [])].some((cpf) => cpf !== data.cpf)
          ? {
              code: 'registration-in-use',
              column: 'matrícula',
              message: 'Matrícula já usada por outro CPF nesta empresa (P-62): confira antes de carregar.',
            }
          : null;
    },

    async prepare() {
      regimes = await collaborators.regimeCatalog();
      costCenters = await collaborators.costCenterCatalog();
      mappings = await departmentMappings();
      companies = (await collaborators.companyCatalog?.()) ?? new Map();
    },

    /**
     * QA da C (P-128): centro de custo fora da cópia é aviso na linha, não bloqueia a carga (R-c: vale também para o código
     * convertido pelo DE → PARA). 1.1-A10 (DP-5): sem centro de custo = Departamento sem correspondência, aviso próprio.
     */
    warningsOf: (data) =>
      data.costCenter === null
        ? [{ code: 'department-without-mapping', column: 'departamento', message: DEPARTMENT_WITHOUT_MAPPING_WARNING }]
        : costCenters.has(caseInsensitiveKey(data.costCenter))
          ? []
          : [{ code: 'cost-center-outside-copy', column: 'centro de custo', message: COST_CENTER_OUTSIDE_COPY_WARNING }],

    validate(input) {
      const { status, ...rest } = input;
      // 1.1-A10 (DP-4/DP-5): centro de custo vazio → o do Departamento pelo DE → PARA (nome normalizado, M-01); sem
      // correspondência, fica vazio (nunca chuta). costCenterOrigin marca a conversão para a prévia e a conferência.
      const converted = String(rest.costCenter ?? '').trim() === '';
      const code = converted ? (mappings.get(foldedName(rest.department)) ?? null) : undefined;
      const prepared = converted ? { ...rest, costCenter: code } : rest;
      const mapped = status === undefined ? undefined : STATUS_BY_LABEL.get(comparableText(status));
      if (status !== undefined && !mapped) {
        throw new ValidationError('invalid-status', 'Situação inválida (use ativo, afastado ou desligado).', { field: 'situação' });
      }

      // 1.1-C2 (C2-b): sem a coluna "nível" (ou vazia), o nível vem do sufixo da função (M-02); não entra na comparação do
      // reenvio (quem foi gravado antes do campo continua "já cadastrado, igual").
      const derivedLevel = String(prepared.level ?? '').trim() === '';
      // revisão: a coluna aceita a grafia da folha (JUNIOR, JR, SENIOR, SR…) pela mesma regra do sufixo (M-02)
      const columnLevel = derivedLevel ? null : (levelFromSuffix(`X ${prepared.level}`).level ?? prepared.level);
      const withLevel = { ...prepared, level: derivedLevel ? levelFromSuffix(prepared.jobFunction).level : columnLevel };
      const result = collaborators.validate(mapped ? { ...withLevel, status: mapped } : withLevel, regimes, {
        costCenterOptional: converted,
        companies, // 1.2.2: empresa fora de "Empresas do grupo" = erro na linha
      });
      const marks = {
        // 'department-mapping' = convertido; 'department-unmapped' = sem correspondência (gravado sem centro de custo).
        ...(converted ? { costCenterOrigin: code ? 'department-mapping' : 'department-unmapped' } : {}),
        ...(derivedLevel ? { levelOrigin: 'function-suffix' } : {}),
      };
      return Object.keys(marks).length > 0 ? { ...result, data: { ...result.data, ...marks } } : result;
    },

    findExisting: (identity, key) => collaborators.findByKey(identity, key),

    /** N-3: nomes dos campos que diferem (com inicial maiúscula), nunca os valores. */
    differences: (existing, data) =>
      Object.entries(COLLABORATOR_FIELDS)
        .filter(
          ([field]) =>
            compared(field, data) &&
            (!OPTIONAL_IN_FILE.includes(field) || (data[field] ?? null) !== null) &&
            (existing[field] ?? null) !== (data[field] ?? null),
        )
        .map(([field, label]) => (field === 'cpf' ? 'CPF' : label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1))),

    /**
     * P-139 e 1.1-carga-cc: as únicas diferenças são campos VAZIOS no cadastro que a carga preenche — o salário (vindo no
     * arquivo) e o centro de custo (convertido pelo DE → PARA). Devolve os campos a preencher (["salary", "costCenter"]) ou
     * false. Desligado não é alterado (L-1).
     */
    fillsOnly: (existing, data) => {
      const fields = [...(fillsSalary(existing, data) ? ['salary'] : []), ...(fillsCostCenter(existing, data) ? ['costCenter'] : [])];
      if (fields.length === 0) return false;
      const rest = Object.keys(COLLABORATOR_FIELDS).every(
        (field) =>
          fields.includes(field) ||
          (field === 'salary' && (data.salary ?? null) === null) || // linha sem salário não conta (1.1-A6)
          (field === 'provider' && (data.provider ?? null) === null) || // revisão 1.1-F2: linha sem prestadora não conta
          !compared(field, data) ||
          (existing[field] ?? null) === (data[field] ?? null),
      );
      return rest ? fields : false;
    },

    fill: (identity, id, data, correlationId, { batchId, approval, origin }, fields = ['salary']) =>
      collaborators.fillFromLoad(
        identity,
        id,
        {
          ...(fields.includes('salary') ? { salary: data.salary } : {}),
          ...(fields.includes('costCenter') ? { costCenter: data.costCenter } : {}),
        },
        correlationId,
        { batchId, approval, origin },
      ),

    // 1.1-A6: o salário só conta quando a linha traz salário — reenviar um arquivo sem a coluna não bloqueia a carga. Já
    // cadastrado sem salário × arquivo com salário continua "dados diferentes" (P-139).
    isSame: (existing, data) =>
      !fillsCostCenter(existing, data) && // 1.1-carga-cc: centro de custo vazio com correspondência = "preencher", não "igual"
      Object.keys(COLLABORATOR_FIELDS).every(
        (field) =>
          (OPTIONAL_IN_FILE.includes(field) && (data[field] ?? null) === null) ||
          !compared(field, data) ||
          (existing[field] ?? null) === (data[field] ?? null),
      ),

    create: (identity, data, correlationId, { batchId, approval, origin }) =>
      collaborators.register(identity, fieldsOnly(data), correlationId, { batchId, approval, origin }),
  });
}
