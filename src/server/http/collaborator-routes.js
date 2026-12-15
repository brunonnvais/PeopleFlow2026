// F38 × F39 — API de colaboradores (padrão da casa: prefixo /api/). Nenhuma regra de negócio aqui: autorização, sigilo,
// validação, portão D10 e auditoria ficam no núcleo (collaborator-list-service, collaborator-service).
// Contratos: docs/planos/f38-grid-padrao.md (seção 4) e docs/planos/f39-cadastro.md (seção 5).
// - GET  /api/colaboradores?pagina=&tamanho=&ordem=&direcao=&busca=&filtro.<coluna>=...   lista (F38)
// - GET  /api/colaboradores/exportar.csv?(mesmos parâmetros, sem pagina/tamanho)             exportação (F-07)
// - GET  /api/colaboradores/:id                                                              detalhe (F39)
// - GET  /api/colaboradores/funcoes-e-turnos                                                 funções e turnos já cadastrados (lista fechada da edição)
// - POST /api/colaboradores                                                                  cadastrar (F39)
// - PUT  /api/colaboradores/:id            { ...campos, versao }                             editar (F39)
// - POST /api/colaboradores/:id/desligar   { versao }                                        desligar (F39)
// - GET  /api/colaboradores/:id/historico?pagina=N                                            histórico (F37)
// A query string e os valores enviados NUNCA vão para o log (podem conter dado pessoal).
import express from 'express';
import {
  AccessDeniedError,
  ChangeNotApprovedError,
  ConcurrencyError,
  StateConflictError,
  NotFoundError,
  PendingDecisionError,
  ValidationError,
} from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { sendCsv } from './csv-response.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { COLLABORATOR_STATUS, isTimeClockExempt } from '../core/collaborators/collaborator.js';
import { CPF_PERMISSION } from '../core/collaborators/collaborator-grid.js';
import { formatCpf, maskCpf } from '../core/shared/values.js';
import { formatMoney, salaryShownIn } from '../core/job-titles/job-title-definitions.js';
import { NO_SALARY_MASK } from '../core/lgpd/salary-read-mask.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '10kb', strict: true, type: 'application/json' });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/** Campos do contrato (pt-BR) → campos do núcleo. Nenhum outro campo é aceito (F39-RN-001). */
const API_FIELDS = Object.freeze({
  cpf: 'cpf',
  empresa: 'companyCode',
  nome: 'name',
  matricula: 'registration',
  admissao: 'admissionDate',
  funcao: 'jobFunction',
  nivel: 'level', // 1.1-C2
  vinculo: 'employmentType',
  centroCusto: 'costCenter',
  departamento: 'department',
  turno: 'shift',
  unidade: 'unit',
  prestadora: 'provider', // 1.1-F2
  situacao: 'status',
});
/** Rótulo do campo nas mensagens do núcleo → campo do contrato (para a tela marcar o campo certo). */
const FIELD_BY_LABEL = Object.freeze({
  cpf: 'cpf',
  empresa: 'empresa',
  nome: 'nome',
  'centro de custo': 'centroCusto',
  departamento: 'departamento',
  turno: 'turno',
  matrícula: 'matricula',
  admissão: 'admissao',
  função: 'funcao',
  nível: 'nivel',
  vínculo: 'vinculo',
  regime: 'vinculo', // 1.1-B (46): o campo do contrato continua "vinculo"; o rótulo do núcleo agora é "regime"
  unidade: 'unidade',
  prestadora: 'prestadora', // 1.1-F2
  situação: 'situacao',
  chave: 'cpf', // v2.4, D55: chave = CPF + código da empresa
});
const STORED_BY_VALUE = Object.freeze(Object.fromEntries(Object.entries(COLLABORATOR_STATUS).map(([stored, value]) => [value, stored])));

/** Coluna no contrato da API (pt-BR). */
const toApiColumn = (column) => ({
  chave: column.key,
  rotulo: column.label,
  tipo: { text: 'texto', date: 'data', list: 'lista' }[column.type],
  classificavel: column.sortable,
  filtro: column.filter,
  pesquisavel: column.searchable,
  principal: column.principal,
  ...(column.nowrap ? { semQuebra: true } : {}), // ex.: CPF não quebra no hífen
  ...(column.options ? { opcoes: column.options.map((option) => ({ valor: option.value, rotulo: option.label })) } : {}),
});

/** Registro do núcleo → detalhe no contrato da API. */
const toApiDetail = (record, canEdit, canSeeCpf, canTerminate = false, canSeeSalary = false, salaryMask = NO_SALARY_MASK) => ({
  id: record.id,
  // CPF sem máscara só para quem tem "CPF do colaborador × ver" (P-83); para os demais, só o miolo.
  cpf: record.cpf ? (canSeeCpf ? formatCpf(record.cpf) : maskCpf(record.cpf)) : null,
  podeVerCpf: canSeeCpf,
  empresa: record.companyCode ?? null,
  nome: record.name ?? null,
  matricula: record.registration,
  admissao: record.admissionDate,
  funcao: record.jobFunction,
  nivel: record.level ?? null, // 1.1-C2
  vinculo: record.employmentType,
  centroCusto: record.costCenter ?? null,
  departamento: record.department ?? null,
  turno: record.shift ?? null,
  unidade: record.unit ?? null,
  prestadora: record.provider ?? null, // 1.1-F2
  dispensadoPonto: isTimeClockExempt(record), // ponto (Bruno, 11/12)
  situacao: COLLABORATOR_STATUS[record.status] ?? null,
  // 1.1-A6: o salário (vindo da carga) só para quem tem "Salário × ver"; para os demais, o campo nem vem.
  // 1.2.8 (AA-17 na leitura): com a máscara ligada, o valor mascarado — também o gravado antes de 23/11.
  ...(canSeeSalary ? { salario: moneyOrNull(salaryMask.collaborator(record.salary ?? null, record.cpf)) } : {}),
  versao: record.version,
  podeEditar: canEdit,
  podeDesligar: canTerminate, // 1.1-A1 (Q-T1): o DP desliga; o RH cadastra e altera
});

const moneyOrNull = (value) => (value === null || value === undefined ? null : formatMoney(value));

class UnsupportedMediaError extends Error {}

/** Corpo JSON → campos do núcleo. Campo desconhecido → ValidationError (400). `versao` sai separada. */
function readInput(body, { allowVersion }) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('invalid-body', 'Requisição inválida.');
  }

  const input = {};
  for (const [key, value] of Object.entries(body)) {
    if (allowVersion && key === 'versao') continue;
    if (!Object.hasOwn(API_FIELDS, key)) {
      throw new ValidationError('unknown-field', 'Campo não pertence ao cadastro de colaboradores.', { field: key });
    }

    input[API_FIELDS[key]] = key === 'situacao' && typeof value === 'string' ? (STORED_BY_VALUE[value] ?? value) : value;
  }

  return input;
}

function readVersion(body) {
  const version = body?.versao;
  if (!Number.isInteger(version) || version < 1) {
    throw new ValidationError('invalid-version', 'Versão do registro ausente ou inválida. Recarregue e tente novamente.', {
      field: 'versao',
    });
  }

  return version;
}

/**
 * @param {{ listService: object, writeService: object|null, historyService?: object, authorizer: { ensure: Function }, logger: object }} deps
 *   authorizer: nas rotas de escrita a permissão é conferida ANTES de ler o corpo — quem não tem permissão recebe 403,
 *   nunca retorno de validação (QA de 09/10/2026). O caso de uso confere de novo (defesa em profundidade).
 *   writeService: casos de uso de escrita (F39); null quando as políticas obrigatórias (P-24/P-34) não estão definidas
 *   para o ambiente — a escrita fica indisponível (falha fechada).
 */
// b7: trilha de acesso a dado restrito (CPF sem máscara); sem ela (testes antigos), nada é registrado.
const NO_ACCESS_LOG = Object.freeze({ record: async () => null });

export function createCollaboratorRoutes({
  listService,
  writeService = null,
  historyService = null,
  approvals = null,
  restrictedAccess = NO_ACCESS_LOG,
  // AA-17 (1.2.8: na leitura): na homologação com PF_MASCARAR_SALARIO=sim, todo salário sai mascarado e a ficha avisa
  salaryMask = NO_SALARY_MASK,
  authorizer,
  logger,
}) {
  if (!authorizer) {
    throw new Error('Rotas de colaboradores: autorizador obrigatório.');
  }

  /** b7 (Seção 11; P-105): quem viu o CPF sem máscara, onde e de quantos registros. */
  const logCpf = (identity, response, where, { entityId = null, label = null, count = 1 } = {}) =>
    restrictedAccess.record(identity, { data: 'cpf', where, entityId, label, count, correlationId: response.locals.correlationId });
  /** 1.1-A6 (Seção 11; P-105): quem viu o salário, onde e de quantos registros (nunca o valor). */
  const logSalary = (identity, response, where, { entityId = null, label = null, count = 1 } = {}) =>
    restrictedAccess.record(identity, { data: 'salary', where, entityId, label, count, correlationId: response.locals.correlationId });
  const labelOf = (record) => `${record.registration} — ${record.name ?? 'sem nome'}`;

  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return; // b1: 202 (pedido) ou 409 (pendência no mesmo registro)
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      // Todos os erros de uma vez (details.errors), cada um com o campo do contrato; "campo" = o primeiro.
      const toField = (label) => FIELD_BY_LABEL[label] ?? label ?? null;
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: toField(item.field),
        mensagem: item.message,
      }));
      if (error.code === 'duplicate-key') {
        // v2.4, D55: chave = CPF + código da empresa (a mesma pessoa pode ter vínculo nas duas empresas).
        const mensagem = 'Já existe um colaborador com este CPF nesta empresa.';
        sendJson(response, 409, { error: mensagem, campo: 'cpf', erros: [{ campo: 'cpf', mensagem }] });
      } else {
        sendJson(response, 400, { error: error.message, campo: toField(error.details.field), erros });
      }
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Colaborador não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: error.message, codigo: 'conflito' });
    } else if (error instanceof StateConflictError) {
      sendJson(response, 409, { error: error.message, codigo: error.code });
    } else if (error instanceof ChangeNotApprovedError) {
      // D10: o portão não autorizou a gravação (fora de desenvolvimento/teste). Nada foi gravado.
      sendJson(response, 409, {
        error: `${error.message} O fluxo de aprovação ainda não está disponível (P-23). Nada foi gravado.`,
        codigo: 'd10',
      });
    } else if (error instanceof PendingDecisionError) {
      sendJson(response, 422, { error: error.message, pergunta: error.details.question ?? null });
    } else if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message, total: error.details.total, limite: error.details.limit });
    } else {
      throw error;
    }
  }

  const searchParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

  async function readBody(request, response) {
    if (!request.is('application/json')) throw new UnsupportedMediaError();
    try {
      await new Promise((resolve, reject) => parseJsonBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch {
      throw new ValidationError('invalid-body', 'Requisição inválida.');
    }

    return request.body;
  }

  function requireWrite() {
    if (!writeService) {
      const error = new PendingDecisionError(
        'write-unavailable',
        'Cadastro indisponível neste ambiente: decisão pendente sobre o que identifica o colaborador e a unidade (P-24/P-34).',
        'P-24',
      );
      error.unavailable = true;
      throw error;
    }

    return writeService;
  }

  const seesCpf = (identity) => authorizer.can(identity, CPF_PERMISSION.module, CPF_PERMISSION.action);
  /** [podeEditar, podeVerCpf, podeDesligar] desta identidade, para as respostas de escrita (1.1-A1). */
  const abilities = async (identity) => [
    await authorizer.can(identity, 'collaborators', 'edit'),
    await seesCpf(identity),
    await authorizer.can(identity, 'collaborator-termination', 'create'),
  ];

  const logWrite = (operation, identity, id, response) =>
    logger.info('Cadastro de colaborador alterado.', {
      operacao: operation,
      userId: identity.userId,
      collaboratorId: id,
      correlationId: response.locals.correlationId,
    });

  /** 1.1-B (46): opções do regime no formulário — CLT (padrão, sem etiqueta) e as etiquetas ativas do RH. */
  async function regimes(_request, response, identity) {
    await authorizer.ensure(identity, 'collaborators', 'view');
    const catalog = writeService ? await writeService.regimeCatalog() : new Map();
    const names = [...catalog.values()].map((tag) => tag.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    sendJson(response, 200, { regimes: ['CLT', ...names] });
  }

  /** 1.1-ajustes-rh: opções da função e do turno na edição — os valores que já estão no cadastro (sem dado pessoal). */
  async function choiceOptions(_request, response, identity) {
    await authorizer.ensure(identity, 'collaborators', 'view');
    const options = writeService ? await writeService.choiceOptions() : { jobFunctions: [], shifts: [] };
    sendJson(response, 200, { funcoes: options.jobFunctions, turnos: options.shifts });
  }

  /** QA da C: opções do centro de custo no formulário — os ativos da cópia dos centros de custo. */
  async function costCenterOptions(_request, response, identity) {
    await authorizer.ensure(identity, 'collaborators', 'view');
    const options = writeService ? await writeService.costCenterOptions() : [];
    sendJson(response, 200, { centrosDeCusto: options.map((option) => ({ codigo: option.code, descricao: option.description })) });
  }

  async function list(request, response, identity) {
    const result = await listService.list(identity, searchParams(request));
    if (await seesCpf(identity)) await logCpf(identity, response, 'Lista de colaboradores', { count: result.rows.length });
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: result.canExport,
    });
  }

  async function exportCsv(request, response, identity) {
    const exported = await listService.exportCsv(identity, searchParams(request));
    if (await seesCpf(identity)) await logCpf(identity, response, 'Exportação da lista de colaboradores', { count: exported.total });
    await sendCsv(response, exported, { logger, identity, list: 'colaboradores' });
  }

  async function detail(_request, response, identity, id) {
    const { record, canEdit, canSeeCpf, canTerminate, canSeeSalary, canEditExemption } = await listService.get(identity, id);
    if (canSeeCpf && record.cpf) await logCpf(identity, response, 'Detalhe do colaborador', { entityId: id, label: labelOf(record) });
    if (canSeeSalary && record.salary !== null && record.salary !== undefined) {
      await logSalary(identity, response, 'Detalhe do colaborador', { entityId: id, label: labelOf(record) }); // 1.1-A6 (P-105)
    }
    // b1: há alteração deste colaborador esperando aprovação? (a tela avisa; uma nova alteração seria recusada — P-92)
    const pending = approvals ? await approvals.pendingFor(`collaborator:${id}`) : null;
    sendJson(response, 200, {
      ...toApiDetail(record, canEdit, canSeeCpf, canTerminate, canSeeSalary, salaryMask),
      ...(salaryMask.active && canSeeSalary && record.salary !== null && record.salary !== undefined ? { salarioMascarado: true } : {}),
      aprovacaoPendente: pending ? pending.id : null,
      podeEditarDispensaPonto: canEditExemption === true, // ponto (Bruno, 11/12): RH e DP
    });
  }

  async function create(request, response, identity) {
    const service = requireWrite();
    const input = readInput(await readBody(request, response), { allowVersion: false });
    const record = await service.register(identity, input, response.locals.correlationId);
    logWrite('create', identity, record.id, response);
    sendJson(response, 201, toApiDetail(record, ...(await abilities(identity))));
  }

  async function update(request, response, identity, id) {
    const service = requireWrite();
    const body = await readBody(request, response);
    const input = readInput(body, { allowVersion: true });
    const version = readVersion(body);
    const record = await service.update(identity, id, input, version, response.locals.correlationId);
    // Sem mudança nos campos: nada foi gravado (mesma versão, sem trilha). A tela diz "Nenhuma alteração para salvar."
    const unchanged = record.version === version;
    if (!unchanged) {
      logWrite('update', identity, id, response);
    }

    sendJson(response, 200, { ...toApiDetail(record, ...(await abilities(identity))), semMudanca: unchanged });
  }

  async function terminate(request, response, identity, id) {
    const service = requireWrite();
    const body = await readBody(request, response);
    const record = await service.terminate(identity, id, readVersion(body), response.locals.correlationId);
    logWrite('terminate', identity, id, response);
    sendJson(response, 200, toApiDetail(record, ...(await abilities(identity))));
  }

  /** Ponto (Bruno, 11/12): { dispensado: true|false, versao } → pedido de mudança da dispensa (202 até a aprovação). */
  async function timeClockExemption(request, response, identity, id) {
    const service = requireWrite();
    const body = await readBody(request, response);
    for (const key of Object.keys(body ?? {})) {
      if (key !== 'dispensado' && key !== 'versao') {
        throw new ValidationError('unknown-field', 'Campo não pertence à dispensa de registro de ponto.', { field: key });
      }
    }

    const version = readVersion(body);
    const record = await service.setTimeClockExemption(identity, id, body.dispensado, version, response.locals.correlationId);
    const unchanged = record.version === version;
    if (!unchanged) logWrite('time-clock-exemption', identity, id, response);
    sendJson(response, 200, { ...toApiDetail(record, ...(await abilities(identity))), semMudanca: unchanged });
  }

  async function history(request, response, identity, id) {
    if (!historyService) {
      sendJson(response, 404, { error: 'Recurso não encontrado.' });
      return;
    }

    const params = searchParams(request);
    for (const key of params.keys()) {
      if (key !== 'pagina') throw new ValidationError('unknown-parameter', 'Parâmetro desconhecido.', { field: key });
    }

    const raw = params.get('pagina') ?? '1';
    const page = /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : Number.NaN;
    const result = await historyService.history(identity, id, page);
    // Histórico com CPF sem máscara (só para quem pode vê-lo) também é acesso a dado restrito.
    const cpfShown =
      (await seesCpf(identity)) && (result.itens ?? []).some((item) => item.mudancas.some((change) => change.campo === 'CPF'));
    // 1.1-A6: histórico com o salário à vista (só para quem vê salário) também.
    const salaryShown = (result.itens ?? []).some((item) => salaryShownIn(item.mudancas));
    if (cpfShown || salaryShown) {
      const { record } = await listService.get(identity, id);
      if (cpfShown) await logCpf(identity, response, 'Histórico do colaborador', { entityId: id, label: labelOf(record) });
      if (salaryShown) await logSalary(identity, response, 'Histórico do colaborador', { entityId: id, label: labelOf(record) });
    }
    sendJson(response, 200, result);
  }

  /** Rota pelo caminho normalizado (comparação exata) e método. */
  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/colaboradores') return read ? [list] : method === 'POST' ? [create, null, 'create'] : null;
    if (path === '/api/colaboradores/exportar.csv') return read ? [exportCsv] : null;
    if (path === '/api/colaboradores/regimes') return read ? [regimes] : null;
    if (path === '/api/colaboradores/centros-de-custo') return read ? [costCenterOptions] : null;
    if (path === '/api/colaboradores/funcoes-e-turnos') return read ? [choiceOptions] : null;
    const parts = path.split('/'); // ['', 'api', 'colaboradores', id, 'desligar'?]
    if (parts.length < 4 || parts.length > 5 || parts[1] !== 'api' || parts[2] !== 'colaboradores' || !ID_PATTERN.test(parts[3])) {
      return null;
    }

    if (parts.length === 5) {
      // 1.1-A1 (Q-T1): desligar é permissão própria (o DP), não "editar" (o RH).
      if (parts[4] === 'desligar' && method === 'POST') return [terminate, parts[3], ['collaborator-termination', 'create']];
      // ponto (Bruno, 11/12): permissão própria (RH e DP), não "editar" o cadastro
      if (parts[4] === 'dispensa-ponto' && method === 'POST') return [timeClockExemption, parts[3], ['time-clock-exemption', 'edit']];
      return parts[4] === 'historico' && read ? [history, parts[3]] : null;
    }

    return read ? [detail, parts[3]] : method === 'PUT' ? [update, parts[3], ['collaborators', 'edit']] : null;
  }

  return async function collaboratorRoutes(request, response, next) {
    const route = match(request.method, response.locals.path);
    if (!route) {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      const [handler, id, permission] = route;
      if (permission) {
        const [module, action] = Array.isArray(permission) ? permission : ['collaborators', permission];
        await authorizer.ensure(identity, module, action); // permissão primeiro (403 antes de 415/400/503)
      }

      await handler(request, response, identity, id);
    } catch (error) {
      if (error instanceof PendingDecisionError && error.unavailable) {
        sendJson(response, 503, { error: error.message, pergunta: error.details.question });
      } else {
        handleError(error, response);
      }
    }
  };
}
