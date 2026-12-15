// F39 — Casos de uso do cadastro: o DP cadastra, edita e desliga (F39 [DEF]). Toda escrita: F35 + portão D10 + auditoria (F37).
// Identidade técnica opaca (id gerado). A CHAVE FUNCIONAL é política injetada obrigatória (P-24, P-32): o código não escolhe.
import { randomUUID } from 'node:crypto';
import {
  assertEditTransition,
  assertInitialStatus,
  buildCollaboratorData,
  CLT,
  COLLABORATOR_FIELDS,
  registrationKey,
  SALARY_FIELD,
  TIME_CLOCK_EXEMPT_FIELD,
  TIME_CLOCK_EXEMPTION_MODULE,
  isTimeClockExempt,
} from './collaborator.js';
import { CPF_PERMISSION } from './collaborator-grid.js';
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, StateConflictError, ValidationError, requirePolicy } from '../shared/errors.js';

/** 1.1-A6: o salário só entra pela carga; os fluxos de mudança (D1) vêm depois do aceite. */
const SALARY_ONLY_BY_LOAD = 'O salário só entra pela carga da folha; a mudança de salário ainda não está disponível.';
const refuseSalary = () => {
  throw new ValidationError('salary-only-by-load', SALARY_ONLY_BY_LOAD, { field: COLLABORATOR_FIELDS[SALARY_FIELD] });
};

/** QA da A1 (d): mensagem da recusa (409). */
export const TERMINATED_MESSAGE = 'Colaborador desligado não pode ser alterado.';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';

const MODULE = 'collaborators';

const snapshot = ({ id: _id, version: _version, ...data }) => data;
/** Só os campos do cadastro (sem a referência da etiqueta), para validar de novo na edição. */
const fieldsOf = (record) => Object.fromEntries(Object.keys(COLLABORATOR_FIELDS).map((field) => [field, record[field] ?? null]));

/**
 * b1 (A2 [DEF]; P-90): o que é da GESTÃO — o gestor do centro de custo aprova. Cargo = "função" até o cadastro de cargos
 * (02). Desligar também é de gestão. 1.1-A1 (T-11, Q-T1): o cadastro (incluir e alterar) é gerado pelo RH e o resto é
 * aprovado pelo DP; o desligamento é gerado pelo DP e aprovado pelo gestor e pelo RH (P-134).
 */
export const MANAGEMENT_FIELDS = Object.freeze(['jobFunction', 'level', 'costCenter']); // 1.1-C2 (C2-a): o nível segue o fluxo da função

/**
 * Etapas da aprovação de uma alteração (P-91: cadastro novo e alteração mista → gestor do centro de custo de destino e RH).
 * 1.1-C4 parte 4: cada parte diz o processo da matriz de aprovadores (9.1) e o centro de custo; `steps` é o padrão do sistema
 * (o que vale quando a matriz não tem linha para o processo).
 */
export function collaboratorRouting(operation, before, after) {
  const part = (process, costCenter, steps) => ({ process, costCenter: costCenter ?? null, steps });
  const parts = [];
  // Desligamento (o DP gera): gestor do centro de custo (A2) e RH (Q-T1); sem gestor, só o RH.
  if (operation === 'terminate') {
    parts.push(
      part('collaborator-termination', before.costCenter, [
        { kind: 'manager', costCenter: before.costCenter, fallback: 'hr' },
        { kind: 'hr' },
      ]),
    );
  } else if (operation === 'create') {
    // Cadastro (o RH gera): gestor do centro de custo (A2) e DP (T-11); sem gestor, o DP (P-134).
    parts.push(
      part('collaborator-create', after.costCenter, [{ kind: 'manager', costCenter: after.costCenter, fallback: 'dp' }, { kind: 'dp' }]),
    );
  } else {
    const changed = Object.keys(COLLABORATOR_FIELDS).filter((field) => (before[field] ?? null) !== (after[field] ?? null));
    if (changed.some((field) => MANAGEMENT_FIELDS.includes(field)))
      parts.push(part('collaborator-management', after.costCenter, [{ kind: 'manager', costCenter: after.costCenter, fallback: 'dp' }]));
    if (changed.some((field) => !MANAGEMENT_FIELDS.includes(field)))
      parts.push(part('collaborator-data', after.costCenter, [{ kind: 'dp' }]));
  }

  return { steps: parts.flatMap((item) => item.steps), parts };
}

const labelOf = (data) => `Colaborador ${data.name ?? data.registration} (matrícula ${data.registration})`;

/**
 * @param {{ store: object, authorizer: object, gate: object, audit: object, transaction?: Function, newId?: () => string,
 *           keyOf: (data: object) => string, unitRequired: boolean,
 *           regimeTags?: { activeTags(): Promise<Array<{ id: string, name: string }>> },
 *           costCenters: () => Promise<Array<{ code: string, status: string }>> }} deps
 *   keyOf — chave funcional de unicidade (P-24/P-32), sem padrão.
 *   unitRequired — unidade obrigatória ou pode ficar pendente (P-34), sem padrão.
 *   regimeTags — etiquetas de regime ATIVAS (46). Sem elas, só CLT é aceito.
 *   costCenters — a cópia dos centros de custo (03, entrega A da 1.1). QA da C: no cadastro e na troca, o centro de custo
 *     é um código ATIVO da cópia; na carga inicial, fora da cópia é aviso (P-128).
 */
/**
 * Revisão da 1.1-F2: a regra "prestadora só para PJ e Terceiro" vale quando a alteração mexe na prestadora ou no regime —
 * editar o turno de quem já tem prestadora não é recusado se a etiqueta foi renomeada depois (o nome é a assunção da regra).
 */
function touchesProvider(before, changes = {}) {
  const changed = (field) =>
    Object.hasOwn(changes, field) && normalizeText(String(changes[field] ?? '')) !== normalizeText(String(before[field] ?? ''));
  return changed('provider') || changed('employmentType');
}

export function createCollaboratorService({
  store,
  authorizer,
  gate,
  audit,
  transaction,
  newId = randomUUID,
  keyOf,
  unitRequired,
  regimeTags = null,
  costCenters,
  companies = null,
}) {
  requirePolicy(keyOf, 'chave funcional do colaborador', 'P-24');
  requirePolicy(unitRequired, 'unidade obrigatória', 'P-34');
  if (typeof costCenters !== 'function') throw new TypeError('Informe a cópia dos centros de custo (costCenters).');
  const policy = { unitRequired: unitRequired === true };

  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      {
        actorUserId: identity.userId,
        actorLogin: identity.login,
        module: MODULE,
        entityType: 'collaborator',
        sensitiveFields: [SALARY_FIELD], // 1.1-A6: mascarado na leitura da trilha para quem não vê salário
        ...change,
      },
      persist,
    );

  async function requireCollaborator(id) {
    const found = await store.findById(id);
    if (!found) {
      throw new NotFoundError();
    }

    return found;
  }

  function functionalKey(data) {
    const key = keyOf(data);
    if (typeof key !== 'string' || key === '') {
      throw new ValidationError('invalid-key', 'Não foi possível determinar a chave do colaborador.', { field: 'chave' });
    }

    return key;
  }

  async function assertKeyAvailable(key, ownId) {
    const existing = await store.findByKey(key);
    if (existing && existing.id !== ownId) {
      throw new ValidationError('duplicate-key', 'Já existe colaborador com a mesma chave.', { field: 'chave' });
    }
  }

  /** 1.1-B (46): etiquetas de regime ativas, pelo nome sem diferenciar maiúsculas (carregadas uma vez por operação). */
  async function regimeCatalog() {
    const tags = regimeTags ? await regimeTags.activeTags() : [];
    return new Map(tags.map((tag) => [caseInsensitiveKey(tag.name), tag]));
  }

  /**
   * O regime vem SÓ das etiquetas ("sem segunda fonte"): CLT (sem etiqueta) ou uma etiqueta ativa. Grava a referência
   * (regimeTagId) e o nome canônico. keep: o regime que o colaborador já tem continua valendo mesmo se a etiqueta foi
   * inativada depois (inativar uma etiqueta não trava a edição de quem já a tem).
   */
  function resolveRegime(data, catalog, keep = null) {
    const wanted = caseInsensitiveKey(data.employmentType);
    if (wanted === caseInsensitiveKey(CLT)) return { ...data, employmentType: CLT, regimeTagId: null };
    if (keep && keep.regimeTagId && wanted === caseInsensitiveKey(keep.employmentType)) {
      return { ...data, employmentType: keep.employmentType, regimeTagId: keep.regimeTagId };
    }

    const tag = catalog.get(wanted);
    if (!tag) {
      throw new ValidationError('unknown-regime', 'Regime não cadastrado: escolha CLT ou uma etiqueta ativa (46).', { field: 'regime' });
    }

    return { ...data, employmentType: tag.name, regimeTagId: tag.id };
  }

  /**
   * 1.2.2 (revisão de 07/11): códigos de "Empresas do grupo" (F41; D55), pela chave sem diferenciar maiúsculas. Vazio quando
   * o cadastro das empresas ainda não tem nenhuma (ambiente novo): aí a conferência não se aplica.
   */
  async function companyCatalog() {
    const registry = companies ? await companies() : [];
    return new Map(registry.map((company) => [caseInsensitiveKey(company.code), company.code]));
  }

  /**
   * Empresa do cadastro/da carga tem de estar em "Empresas do grupo" (grava o código como está lá). keep: o valor que o
   * colaborador já tem continua valendo sem troca (cadastros antigos, até a conferência da base).
   */
  function resolveCompany(data, catalog, keep = null) {
    if (!catalog || catalog.size === 0) return data;
    const wanted = caseInsensitiveKey(data.companyCode);
    if (keep && wanted === caseInsensitiveKey(keep.companyCode)) return { ...data, companyCode: keep.companyCode };
    const code = catalog.get(wanted);
    if (!code) {
      throw new ValidationError(
        'company-not-registered',
        'Empresa não cadastrada em "Empresas do grupo": use o código exatamente como está lá, com os zeros à esquerda (ex.: 00001).',
        { field: 'empresa' },
      );
    }

    return { ...data, companyCode: code };
  }

  /** QA da C: códigos ATIVOS da cópia, pela chave sem diferenciar maiúsculas (carregados uma vez por operação). */
  async function costCenterCatalog() {
    const active = (await costCenters()).filter((record) => record.status === 'ATIVO');
    return new Map(active.map((record) => [caseInsensitiveKey(record.code), record.code]));
  }

  /**
   * Centro de custo escolhido da cópia (grava o código como está nela). keep: o valor que o colaborador já tem continua
   * valendo sem troca, mesmo fora da cópia (cadastros antigos e a carga, até a P-128).
   */
  function resolveCostCenter(data, catalog, keep = null) {
    const wanted = caseInsensitiveKey(data.costCenter);
    if (keep && wanted === caseInsensitiveKey(keep.costCenter)) return { ...data, costCenter: keep.costCenter };
    const code = catalog.get(wanted);
    if (!code) {
      throw new ValidationError('cost-center-not-in-copy', 'Escolha um centro de custo ativo da cópia dos centros de custo.', {
        field: 'centroCusto',
      });
    }

    return { ...data, costCenter: code };
  }

  /**
   * 1.1-ajustes-rh (teste do RH, Ivonilda, 10/11): função e turno em lista fechada — só os valores que já estão no cadastro
   * de colaboradores (pela chave sem diferenciar maiúsculas; grava o valor como está no cadastro). [ASSUNÇÃO FUNCIONAL
   * TEMPORÁRIA] "o que já está cadastrado" = os valores do próprio cadastro (a lista de Cargos e salários não bate com a
   * função da folha). Só na ALTERAÇÃO (o pedido é da edição): o cadastro manual e a carga da folha gravam o que vem.
   */
  async function choiceCatalog() {
    const people = await store.list();
    const valuesOf = (field) => {
      const map = new Map();
      for (const person of people) {
        const value = normalizeText(String(person[field] ?? ''));
        if (value && !map.has(caseInsensitiveKey(value))) map.set(caseInsensitiveKey(value), value);
      }
      return map;
    };
    return { jobFunction: valuesOf('jobFunction'), shift: valuesOf('shift') };
  }

  const CHOICES = Object.freeze([
    ['jobFunction', 'funcao', 'function-not-registered', 'Escolha uma função da lista (as que já estão no cadastro).'],
    ['shift', 'turno', 'shift-not-registered', 'Escolha um turno da lista (os que já estão no cadastro).'],
  ]);

  /** keep: o valor que o colaborador já tem continua valendo sem troca. Confere todos e recusa com a lista dos erros. */
  function resolveChoices(data, catalog, keep = null) {
    const resolved = { ...data };
    const errors = [];
    for (const [key, field, code, message] of CHOICES) {
      const wanted = caseInsensitiveKey(data[key]);
      if (keep && wanted === caseInsensitiveKey(keep[key] ?? '')) {
        resolved[key] = keep[key];
        continue;
      }
      const found = catalog[key].get(wanted);
      if (found) resolved[key] = found;
      else errors.push({ field, code, message });
    }
    if (errors.length > 0) throw new ValidationError(errors[0].code, errors[0].message, { field: errors[0].field, errors });
    return resolved;
  }

  /** Valida sem gravar (também usado pela prévia do importador, com o catálogo de regimes carregado antes). */
  function validate(input, catalog = new Map(), { costCenterOptional = false, providerRule = true, companies: companyCodes = null } = {}) {
    const data = resolveCompany(
      resolveRegime(buildCollaboratorData(input, { ...policy, costCenterOptional, providerRule }), catalog),
      companyCodes,
    );
    assertInitialStatus(data.status);
    return { data, key: functionalKey(data) };
  }

  return Object.freeze({
    /**
     * 1.2.2 (revisão de 07/11, item 2.5): índice (empresa + matrícula, P-62) → CPFs já gravados, para a carga apontar
     * matrícula usada por outro CPF na mesma empresa. Leitura interna (sem identidade), como as listas de apoio da carga.
     */
    async registrationIndex() {
      const index = new Map();
      for (const person of await store.list()) {
        const key = registrationKey(person);
        index.set(key, new Set([...(index.get(key) ?? []), person.cpf]));
      }

      return index;
    },

    /** Chave funcional calculada pela política (usada pelo importador para idempotência). */
    keyOf: functionalKey,
    validate,
    regimeCatalog,
    costCenterCatalog,
    companyCatalog,

    /** 1.1-ajustes-rh: opções do formulário — as funções e os turnos que já estão no cadastro, em ordem alfabética. */
    async choiceOptions() {
      const catalog = await choiceCatalog();
      const sorted = (map) => [...map.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      return { jobFunctions: sorted(catalog.jobFunction), shifts: sorted(catalog.shift) };
    },

    /** QA da C: opções do formulário — os centros de custo ATIVOS da cópia, com a descrição (filial · local · atividade). */
    async costCenterOptions() {
      return (await costCenters())
        .filter((record) => record.status === 'ATIVO')
        .map((record) => ({
          code: record.code,
          description: [record.branchName, record.locationName, record.activityName].filter(Boolean).join(' · '),
        }))
        .sort((a, b) => a.code.localeCompare(b.code));
    },

    async get(identity, id) {
      await authorizer.ensure(identity, MODULE, 'view');
      return requireCollaborator(id);
    },

    async list(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      return store.list();
    },

    async findByKey(identity, key) {
      await authorizer.ensure(identity, MODULE, 'view');
      return store.findByKey(key);
    },

    /** Cadastrar (admissão registrada pelo DP até a 2.1 — F12). */
    async register(identity, input, correlationId, { batchId, approval, origin } = {}) {
      // b4: na carga inicial aprovada (6.8 C7), quem gerou responde pelo "Importador × criar" (a Ivonilda, do RH, também
      // gera); o cadastro manual continua exigindo "Cadastro de colaboradores × criar".
      if (origin?.kind === 'initial-load') {
        if (!approval) throw new TypeError('A carga inicial só grava com o pedido aprovado.');
        await authorizer.ensure(identity, 'imports', 'create');
      } else {
        await authorizer.ensure(identity, MODULE, 'create');
      }

      if (origin?.kind !== 'initial-load' && (input?.[SALARY_FIELD] ?? null) !== null) refuseSalary();
      // 1.1-A10 (R-a): na carga inicial o centro de custo pode faltar (sem correspondência no DE → PARA; vira pendência).
      const validated = validate(input, await regimeCatalog(), {
        costCenterOptional: origin?.kind === 'initial-load',
        companies: await companyCatalog(), // 1.2.2
      });
      // A carga inicial grava o código como veio (aviso na prévia, P-128); o cadastro manual escolhe da cópia.
      const data = origin?.kind === 'initial-load' ? validated.data : resolveCostCenter(validated.data, await costCenterCatalog());
      const { key } = validated;
      await assertKeyAvailable(key);
      const record = { id: newId(), ...data, [TIME_CLOCK_EXEMPT_FIELD]: false, version: 1 };
      const proposal = {
        label: labelOf(data),
        lockKey: `collaborator-key:${key}`, // P-92: dois cadastros pendentes com a mesma chave CPF + empresa
        before: null,
        after: snapshot(record),
        routing: collaboratorRouting('create', null, data),
        replay: { action: 'register', args: { input } },
      };

      return write(
        identity,
        { operation: 'create', entityId: approval ? record.id : null, correlationId, batchId, proposal, approval, origin },
        async () => {
          await store.insert(record, key);
          return { before: null, after: snapshot(record), result: record };
        },
      );
    },

    /**
     * 1.1-S1 (P-139): a carga aprovada preenche o salário de quem já está cadastrado sem salário (a única diferença da
     * linha). Só pela carga (o mesmo "Importador × criar" de quem gerou e o pedido aprovado); salário já preenchido ou
     * colaborador desligado: recusado. Trilha: "Carga inicial", arquivo e quem aprovou, com o salário mascarável.
     */
    async fillSalaryFromLoad(identity, id, salary, correlationId, options = {}) {
      return this.fillFromLoad(identity, id, { salary }, correlationId, options);
    },

    /**
     * 1.1-carga-cc (Bruno, 11/11): a mesma regra da P-139 para o CENTRO DE CUSTO vazio — a carga aprovada preenche o centro
     * de custo convertido pelo DE → PARA aprovado (A10) de quem já está cadastrado sem ele. NUNCA sobrescreve: salário ou
     * centro de custo já preenchido = recusa (a carga inteira é desfeita, tudo ou nada). O código precisa ser ativo na cópia.
     * @param {{ salary?: number|null, costCenter?: string|null }} fill os campos a preencher (só os presentes contam)
     */
    async fillFromLoad(identity, id, fill, correlationId, { batchId, approval, origin } = {}) {
      if (origin?.kind !== 'initial-load' || !approval) throw new TypeError('A carga só preenche campos vazios com o pedido aprovado.');
      await authorizer.ensure(identity, 'imports', 'create');
      const before = await requireCollaborator(id);
      if (before.status === 'terminated') throw new StateConflictError('terminated-collaborator', TERMINATED_MESSAGE);
      const fillsSalary = (fill?.salary ?? null) !== null;
      const fillsCostCenter = normalizeText(String(fill?.costCenter ?? '')) !== '';
      if (!fillsSalary && !fillsCostCenter) throw new TypeError('Nada a preencher.');
      if (fillsSalary && (before.salary ?? null) !== null) refuseSalary();
      if (fillsCostCenter && normalizeText(String(before.costCenter ?? '')) !== '') {
        throw new StateConflictError('cost-center-filled', 'O centro de custo já está preenchido: a carga não o substitui.');
      }
      // 1.1-A10 (revisão): quem entrou pela carga sem centro de custo (DP-5) também recebe o salário da carga.
      // revisão da 1.1-F2: só esses campos mudam; a prestadora gravada não é conferida de novo contra o nome atual da etiqueta
      const validated = validate(
        {
          ...fieldsOf(before),
          ...(fillsSalary ? { salary: fill.salary } : {}),
          ...(fillsCostCenter ? { costCenter: fill.costCenter } : {}),
        },
        await regimeCatalog(),
        { costCenterOptional: true, providerRule: false },
      );
      const costCenter = fillsCostCenter ? resolveCostCenter(validated.data, await costCenterCatalog()).costCenter : before.costCenter;
      const after = {
        ...before,
        ...(fillsSalary ? { salary: validated.data.salary } : {}),
        ...(fillsCostCenter ? { costCenter } : {}),
        version: before.version + 1,
      };
      const proposal = {
        label: labelOf(before),
        lockKey: `collaborator:${id}`,
        before: snapshot(before),
        after: snapshot(after),
        routing: { steps: [] }, // nunca vira pedido próprio: vem dentro do pedido da carga, já aprovado
        replay: null,
      };
      return write(identity, { operation: 'update', entityId: id, correlationId, batchId, proposal, approval, origin }, async () => {
        await store.update(after, functionalKey(before), before.version);
        return { before: snapshot(before), after: snapshot(after), result: after };
      });
    },

    /** Editar campos do cadastro mínimo (inclui ativo ↔ afastado — [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-37). */
    async update(identity, id, changes, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      if (changes && Object.hasOwn(changes, SALARY_FIELD)) refuseSalary();
      const before = await requireCollaborator(id);
      // QA da A1 (d): desligado não é alterado — nem por um pedido feito antes do desligamento e aprovado depois (a
      // aprovação repete este caso de uso). Reativação: P-138.
      if (before.status === 'terminated') {
        throw new StateConflictError('terminated-collaborator', TERMINATED_MESSAGE);
      }

      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      const data = resolveChoices(
        resolveCostCenter(
          resolveCompany(
            resolveRegime(
              buildCollaboratorData({ ...fieldsOf(before), ...changes }, { ...policy, providerRule: touchesProvider(before, changes) }),
              await regimeCatalog(),
              before,
            ),
            await companyCatalog(), // 1.2.2: empresa de "Empresas do grupo" (a atual continua valendo)
            before,
          ),
          await costCenterCatalog(),
          before,
        ),
        await choiceCatalog(),
        before,
      );
      assertEditTransition(before.status, data.status);
      // Nada mudou nos campos (depois da normalização, ex.: espaços extras): não grava, não passa pelo portão D10, não
      // registra trilha e não incrementa a versão — salvar sem mudança não polui a auditoria (QA de 09/10/2026).
      if (Object.keys(COLLABORATOR_FIELDS).every((field) => (before[field] ?? null) === (data[field] ?? null))) {
        return before;
      }

      // Trocar o CPF exige poder vê-lo (P-83): quem só vê o CPF mascarado não o sobrescreve às cegas nem usa a recusa
      // de chave repetida para descobrir CPFs cadastrados. [DECISÃO TÉCNICA DE SEGURANÇA]
      if (data.cpf !== (before.cpf ?? null)) {
        await authorizer.ensure(identity, CPF_PERMISSION.module, CPF_PERMISSION.action);
      }

      const key = functionalKey(data);
      await assertKeyAvailable(key, id);
      // a dispensa de registro de ponto não muda pela edição comum (caso de uso próprio)
      const after = { id, ...data, [TIME_CLOCK_EXEMPT_FIELD]: isTimeClockExempt(before), version: before.version + 1 };

      const proposal = {
        label: labelOf(data),
        lockKey: `collaborator:${id}`,
        before: snapshot(before),
        after: snapshot(after),
        routing: collaboratorRouting('update', before, data),
        replay: { action: 'update', args: { id, changes, expectedVersion } },
      };
      return write(identity, { operation: 'update', entityId: id, correlationId, proposal, approval }, async () => {
        await store.update(after, key, expectedVersion);
        return { before: snapshot(before), after: snapshot(after), result: after };
      });
    },

    /** Desligar (F39 [DEF]). 1.1-A1 (Q-T1): permissão própria, "Desligamento de colaborador × criar" (o DP). Sem data/motivo (P-38). */
    async terminate(identity, id, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, 'collaborator-termination', 'create');
      const before = await requireCollaborator(id);
      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if (before.status === 'terminated') {
        throw new ValidationError('already-terminated', 'O colaborador já está desligado.', { field: 'situação' });
      }

      const after = { ...before, status: 'terminated', version: before.version + 1 };
      const proposal = {
        label: labelOf(before),
        lockKey: `collaborator:${id}`,
        before: snapshot(before),
        after: snapshot(after),
        routing: collaboratorRouting('terminate', before, after),
        replay: { action: 'terminate', args: { id, expectedVersion } },
      };
      return write(identity, { operation: 'terminate', entityId: id, correlationId, proposal, approval }, async () => {
        await store.update(after, functionalKey(after), expectedVersion);
        return { before: snapshot(before), after: snapshot(after), result: after };
      });
    },

    /**
     * Ponto (Bruno, 11/12): marca ou desmarca "Dispensado de registro de ponto". Só com "Dispensa de registro de ponto ×
     * editar" (RH e DP nas sementes); não exige "Cadastro × editar" (o DP não edita o cadastro, Q-T1). Passa pelo portão D10
     * como os demais dados do colaborador (processo "collaborator-data": o DP aprova; quem pediu não aprova, D51) e a trilha
     * guarda quem mudou e quando. Desligado não muda (QA da A1, d).
     */
    async setTimeClockExemption(identity, id, exempt, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, TIME_CLOCK_EXEMPTION_MODULE, 'edit');
      if (typeof exempt !== 'boolean') {
        throw new ValidationError('invalid-exemption', 'Escolha sim ou não para a dispensa de registro de ponto.', {
          field: 'dispensadoPonto',
        });
      }

      const before = await requireCollaborator(id);
      if (before.status === 'terminated') throw new StateConflictError('terminated-collaborator', TERMINATED_MESSAGE);
      if (before.version !== expectedVersion) throw new ConcurrencyError();
      if (isTimeClockExempt(before) === exempt) return before; // nada muda: sem pedido nem trilha

      const after = { ...before, [TIME_CLOCK_EXEMPT_FIELD]: exempt, version: before.version + 1 };
      const proposal = {
        label: labelOf(before),
        lockKey: `collaborator:${id}`,
        before: snapshot(before),
        after: snapshot(after),
        routing: {
          steps: [{ kind: 'dp' }],
          parts: [{ process: 'collaborator-data', costCenter: before.costCenter ?? null, steps: [{ kind: 'dp' }] }],
        },
        replay: { action: 'time-clock-exemption', args: { id, exempt, expectedVersion } },
      };
      return write(identity, { operation: 'update', entityId: id, correlationId, proposal, approval }, async () => {
        await store.update(after, functionalKey(before), expectedVersion);
        return { before: snapshot(before), after: snapshot(after), result: after };
      });
    },
  });
}

/** Executor da fila (b1): reaplica a alteração aprovada como quem gerou, com as mesmas validações. */
export const collaboratorExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'register') return service.register(identity, args.input, request.correlationId, { approval });
  if (action === 'update')
    return service.update(identity, args.id, args.changes, args.expectedVersion, request.correlationId, { approval });
  if (action === 'terminate') return service.terminate(identity, args.id, args.expectedVersion, request.correlationId, { approval });
  if (action === 'time-clock-exemption')
    return service.setTimeClockExemption(identity, args.id, args.exempt, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
