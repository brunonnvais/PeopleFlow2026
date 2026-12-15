// b1 — API da fila de aprovação e do registro de gestores de centro de custo. Nenhuma regra aqui: quem pode decidir,
// quem gerou não aprova (D51), motivo da reprovação e reaplicação ficam no núcleo (approval-service).
// - GET  /api/aprovacoes/decidir?(grid F38)    "Para eu decidir";  /api/aprovacoes/minhas?(grid F38)  "Minhas solicitações"
// - GET  /api/aprovacoes/perguntas?(grid F38)  1.1-C4.1: "Perguntas para mim" (pergunta sem resposta)
// - GET  /api/aprovacoes/decidir/exportar.csv, /api/aprovacoes/minhas/exportar.csv   CSV (F-07)
// - GET  /api/aprovacoes/:id                                     detalhe (de → para, etapas, o que esta pessoa pode fazer)
// - POST /api/aprovacoes/:id/decisao { decisao: aprovar|reprovar|revisar, motivo?, voltarPara?, versao }
//   1.1-C4.1: revisar devolve ao solicitante; reprovar com voltarPara (índice de uma etapa anterior aprovada) volta a ela
// - POST /api/aprovacoes/:id/perguntas { para, texto, versao }          1.1-C4.1: questionar (só texto, Q-C4-3)
// - POST /api/aprovacoes/:id/perguntas/:pergunta/resposta { texto, versao }   quem foi perguntado responde
// - GET  /api/gestores-centro-custo                              registro de gestores (P-89)
// - GET  /api/gestores-centro-custo/candidatos                   usuários ativos que podem ser gestores
// - PUT  /api/gestores-centro-custo { centroCusto, usuario, versao }   define/troca (vira pedido: 202)
// - POST /api/gestores-centro-custo/retirar { centroCusto, versao }   retira (vira pedido: 202)
import express from 'express';
import {
  AccessDeniedError,
  ConcurrencyError,
  NotFoundError,
  PendingDecisionError,
  StateConflictError,
  ValidationError,
} from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { CPF_PERMISSION } from '../core/collaborators/collaborator-grid.js';
import {
  presentChanges,
  presentEvents,
  presentQuestions,
  presentSteps,
  statusLabel,
  operationLabelOf,
} from '../core/approvals/approval-presenter.js';
import { formatDateTime } from '../core/audit/entity-history.js';
import { sendCsv } from './csv-response.js';
import { JOB_TITLE_MODULE, SALARY_PERMISSION, salaryShownIn } from '../core/job-titles/job-title-definitions.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { createSalaryAccess } from '../core/collaborators/salary-access.js';
import { NO_SALARY_MASK } from '../core/lgpd/salary-read-mask.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '10kb', strict: true, type: 'application/json' });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
/** Trecho do caminho decodificado; inválido vira null (o caso de uso responde "não encontrado"). */
/** AAAA-MM-DD → DD/MM/AAAA. */
const formatDate = (ymd) => ymd.split('-').reverse().join('/');
const safeDecode = (segment) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
};
const DECISIONS = Object.freeze({ aprovar: 'approve', reprovar: 'reject', revisar: 'return' });
/** Situação do pedido na API (1.1-C4.1: "devolvida", para revisão). */
const STATUS_KEYS = Object.freeze({ pending: 'pendente', approved: 'aprovada', rejected: 'reprovada', returned: 'devolvida' });

class UnsupportedMediaError extends Error {}

const toApiColumn = (column) => ({
  chave: column.key,
  rotulo: column.label,
  tipo: { text: 'texto', date: 'data', list: 'lista' }[column.type],
  classificavel: column.sortable,
  filtro: column.filter,
  pesquisavel: column.searchable,
  principal: column.principal,
  secundaria: column.secondary === true,
  ...(column.options
    ? {
        opcoes: column.options.map((option) => ({
          valor: option.value,
          rotulo: option.label,
          ...(option.tone ? { tom: option.tone } : {}),
        })),
      }
    : {}),
});

/**
 * @param {{ approvals: object, listService: object, managers: object, managerList?: object, authorizer: object, logger: object }} deps
 */
// b7: trilha de acesso a dado restrito (CPF sem máscara); sem ela (testes antigos), nada é registrado.
const NO_ACCESS_LOG = Object.freeze({ record: async () => null });

export function createApprovalRoutes({
  approvals,
  listService,
  managers,
  authorizer,
  logger,
  restrictedAccess = NO_ACCESS_LOG,
  salaryAccess = createSalaryAccess({ authorizer }),
  accessEmailStatus = null,
  salaryMask = NO_SALARY_MASK, // 1.2.8 (AA-17 na leitura): o salário dos pedidos sai mascarado
}) {
  /** O salário do pedido como sai do servidor: do colaborador (pelo CPF do pedido) ou do cargo (pelo id do cargo). */
  function salaryValueOf(request) {
    if (!salaryMask.active) return null;
    if (request.module === 'collaborators') {
      const cpf = request.after?.cpf ?? request.before?.cpf ?? null;
      return (value) => salaryMask.collaborator(value, cpf);
    }

    if (request.module === JOB_TITLE_MODULE) return (value) => salaryMask.jobTitle(value, request.entityId ?? null);
    return null;
  }

  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      const erros = [{ campo: error.details.field ?? null, mensagem: error.message }];
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code, erros });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Pedido não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: error.message, codigo: 'conflito' });
    } else if (error instanceof StateConflictError) {
      sendJson(response, 409, { error: error.message, codigo: error.code });
    } else if (error instanceof PendingDecisionError) {
      sendJson(response, 422, { error: error.message, pergunta: error.details.question ?? null });
    } else if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message, total: error.details.total, limite: error.details.limit });
    } else {
      throw error;
    }
  }

  async function readBody(request, response) {
    if (!request.is('application/json')) throw new UnsupportedMediaError();
    try {
      await new Promise((resolve, reject) => parseJsonBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch {
      throw new ValidationError('invalid-body', 'Requisição inválida.');
    }

    const body = request.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new ValidationError('invalid-body', 'Requisição inválida.');
    return body;
  }

  function onlyFields(body, allowed) {
    for (const key of Object.keys(body)) {
      if (!allowed.includes(key)) throw new ValidationError('unknown-field', 'Campo inválido.', { field: key });
    }
  }

  function readVersion(body, { allowZero = false } = {}) {
    const min = allowZero ? 0 : 1;
    if (!Number.isInteger(body.versao) || body.versao < min) {
      throw new ValidationError('invalid-version', 'Versão ausente ou inválida. Recarregue e tente novamente.', { field: 'versao' });
    }

    return body.versao;
  }

  const gridParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

  async function list(request, response, identity, which) {
    const params = gridParams(request);
    const result = await listService.list(identity, which, params);
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: true,
    });
  }

  async function exportCsv(request, response, identity, which) {
    await sendCsv(response, await listService.exportCsv(identity, which, gridParams(request)), {
      logger,
      identity,
      list: `aprovacoes-${which}`,
    });
  }

  /** Revisão da S1: com troca de centro de custo, o alcance de equipe tem de valer no de origem E no de destino. */
  async function canSeeCollaboratorSalary(identity, request) {
    const centers = [...new Set([request.before?.costCenter, request.after?.costCenter].filter((code) => typeof code === 'string'))];
    if (centers.length === 0) return salaryAccess.total(identity);
    for (const code of centers) if (!(await salaryAccess.ofCostCenter(identity, code))) return false;
    return true;
  }

  async function detailBody(identity, id, getOptions = {}) {
    const {
      request,
      canDecide,
      isRequester,
      waiting = [],
      notices = [],
      currentStep = -1,
      deadline = null,
      canAsk = false,
      canAnswer = [],
      backOptions = [],
    } = await approvals.get(identity, id, getOptions);
    const viewer = {
      canSeeCpf: await authorizer.can(identity, CPF_PERMISSION.module, CPF_PERMISSION.action),
      // 1.1-F8: cargos, só o alcance total; 1.1-S1 (T-16): pedido de colaborador, total ou da equipe (centro de custo dele).
      canSeeSalary:
        request.module === 'collaborators'
          ? await canSeeCollaboratorSalary(identity, request)
          : await authorizer.can(identity, SALARY_PERMISSION.module, SALARY_PERMISSION.action),
      ...(salaryValueOf(request) ? { salaryValue: salaryValueOf(request) } : {}),
    };
    return {
      id: request.id,
      oQue: request.label,
      operacao: operationLabelOf(request),
      situacao: STATUS_KEYS[request.status] ?? 'pendente',
      situacaoRotulo: statusLabel(request.status),
      pedidoPor: request.requestedByLogin ?? null,
      pedidoEm: formatDateTime(request.requestedAt),
      decididoEm: request.decidedAt ? formatDateTime(request.decidedAt) : null,
      motivo: request.reason ?? null,
      mudancas: presentChanges(request, viewer),
      etapas: presentSteps(request, currentStep),
      // 1.1-C4.1: etapa atual, prazo, perguntas e o que esta pessoa pode fazer
      etapaAtual: currentStep >= 0 ? currentStep : null,
      prazo: deadline ? { dias: deadline.days, ate: formatDate(deadline.due), vencido: deadline.overdue } : null,
      perguntas: presentQuestions(request, canAnswer),
      eventos: presentEvents(request),
      podePerguntar: canAsk,
      voltarParaOpcoes: backOptions.map((index) => ({ indice: index, aprovador: request.steps[index].label })),
      paraQuemPerguntar: canAsk
        ? (await approvals.askCandidates(identity, id)).map(({ userId, login }) => ({ usuario: userId, login }))
        : [],
      versao: request.version,
      podeDecidir: canDecide,
      souSolicitante: isRequester,
      aguarda: waiting.length > 0 ? waiting.join(' ') : null, // P-132: ex.: "Aguarda decisão de quem pode ver salário."
      avisos: notices, // 1.1-C4 parte 3: procuração (etapa com salário que vai ao RH; o gestor vê quem decide no lugar dele)
      modulo: request.module,
      // Registro alterado (ou criado, depois de aprovado): a tela leva a ele (ex.: o colaborador ou o grupo).
      registro: request.result?.entityId ?? request.entityId ?? null,
    };
  }

  async function detail(request, response, identity, id) {
    // 1.1-C4.1: abrir o pedido (GET) marca o "visto"; HEAD não
    const body = await detailBody(identity, id, { markSeen: request.method === 'GET', correlationId: response.locals.correlationId });
    // b7: pedido com o CPF sem máscara (cadastro de colaborador, para quem pode vê-lo) — trilha de acesso (P-105).
    const cpfShown = body.mudancas.some(
      (change) => change.campo === 'CPF' && /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(String(change.depois ?? change.antes ?? '')),
    );
    if (cpfShown) {
      await restrictedAccess.record(identity, {
        data: 'cpf',
        where: 'Pedido de aprovação',
        entityId: id,
        label: body.oQue,
        count: 1,
        correlationId: response.locals.correlationId,
      });
    }

    // 1.1-F8: pedido de cargo com o salário à vista (só para quem vê salário) — trilha de acesso (P-105).
    // 1.1-A6: também o cadastro de colaborador vindo com salário.
    if ((body.modulo === JOB_TITLE_MODULE || body.modulo === 'collaborators') && salaryShownIn(body.mudancas)) {
      await restrictedAccess.record(identity, {
        data: 'salary',
        where: 'Pedido de aprovação',
        entityId: id,
        label: body.oQue,
        count: 1,
        correlationId: response.locals.correlationId,
      });
    }

    sendJson(response, 200, body);
  }

  async function decide(request, response, identity, id) {
    const body = await readBody(request, response);
    onlyFields(body, ['decisao', 'motivo', 'versao', 'voltarPara']);
    const decision = DECISIONS[body.decisao];
    if (!decision) throw new ValidationError('invalid-decision', 'Decisão inválida (aprovar, reprovar ou revisar).', { field: 'decisao' });
    if (body.voltarPara !== undefined && body.voltarPara !== null && decision !== 'reject') {
      throw new ValidationError('invalid-step', 'Voltar para uma etapa só ao reprovar.', { field: 'voltarPara' });
    }

    await approvals.decide(
      identity,
      id,
      { decision, reason: body.motivo, expectedVersion: readVersion(body), backToStep: body.voltarPara ?? null },
      response.locals.correlationId,
    );
    logger.info('Pedido de aprovação decidido.', {
      decisao: body.decisao,
      userId: identity.userId,
      requestId: id,
      correlationId: response.locals.correlationId,
    });
    const detail = await detailBody(identity, id);
    // QA da A7: aprovada a criação de um usuário, a tela diz se o e-mail de acesso já saiu ou está na fila de envio.
    // revisão: a decisão já foi aplicada; uma falha ao ler a situação do e-mail não pode virar erro (fica "na fila")
    const decided = await approvals
      .get(identity, id)
      .then((view) => view.request)
      .catch(() => ({}));
    const email =
      accessEmailStatus &&
      decided.module === 'users' &&
      decided.operation === 'create' &&
      decided.status === 'approved' &&
      decided.after?.login
        ? await accessEmailStatus(decided.after.login).catch(() => 'fila')
        : null;
    sendJson(response, 200, { ...detail, ...(email ? { emailAcesso: email } : {}) });
  }

  /** 1.1-C4.1: questionar (pergunta em texto a um usuário ativo). */
  async function ask(request, response, identity, id) {
    const body = await readBody(request, response);
    onlyFields(body, ['para', 'texto', 'versao']);
    await approvals.ask(
      identity,
      id,
      { toUserId: body.para, text: body.texto, expectedVersion: readVersion(body) },
      response.locals.correlationId,
    );
    sendJson(response, 200, await detailBody(identity, id));
  }

  /** 1.1-C4.1: resposta de quem foi perguntado. */
  async function answer(request, response, identity, [id, questionId]) {
    const body = await readBody(request, response);
    onlyFields(body, ['texto', 'versao']);
    await approvals.answer(
      identity,
      id,
      questionId,
      { text: body.texto, expectedVersion: readVersion(body) },
      response.locals.correlationId,
    );
    sendJson(response, 200, await detailBody(identity, id));
  }

  async function managerList(request, response, identity) {
    const result = await managers.listGrid(identity, gridParams(request));
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: result.canExport,
      podeEditar: result.canEdit,
      podeVerHistorico: result.canSeeHistory,
    });
  }

  async function managerExport(request, response, identity) {
    await sendCsv(response, await managers.exportCsv(identity, gridParams(request)), { logger, identity, list: 'gestores-centro-custo' });
  }

  async function managerCandidates(_request, response, identity) {
    const users = await managers.candidates(identity);
    sendJson(response, 200, { itens: users.map(({ userId, login }) => ({ usuario: userId, login })) });
  }

  async function managerSet(request, response, identity) {
    const body = await readBody(request, response);
    onlyFields(body, ['centroCusto', 'usuario', 'versao']);
    const version = readVersion(body, { allowZero: true });
    await managers.set(identity, { costCenter: body.centroCusto, userId: body.usuario }, version, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  async function managerDetail(_request, response, identity, key) {
    const row = await managers.find(identity, key);
    sendJson(response, 200, {
      id: row.id,
      centroCusto: row.costCenter,
      descricao: row.description,
      gestor: row.login,
      foraDaCopia: row.outside,
      usuario: row.userId,
      versao: row.version,
      podeEditar: row.canEdit,
      podeVerHistorico: row.canSeeHistory,
      pendente: row.pending
        ? { aprovacao: row.pending.requestId, pedidoEm: row.pending.requestedAt, pedidoPor: row.pending.requestedByLogin }
        : null,
    });
  }

  async function managerHistory(request, response, identity, key) {
    const page = Number(gridParams(request).get('pagina') ?? '1');
    sendJson(response, 200, await managers.history(identity, key, page));
  }

  async function managerRemove(request, response, identity) {
    const body = await readBody(request, response);
    onlyFields(body, ['centroCusto', 'versao']);
    await managers.remove(identity, body.centroCusto, readVersion(body), response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  /** [handler, id, permissão a conferir antes de ler o corpo] pelo caminho normalizado e método. */
  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    for (const which of ['decidir', 'minhas', 'perguntas']) {
      if (path === `/api/aprovacoes/${which}`) return read ? [list, which] : null;
      if (path === `/api/aprovacoes/${which}/exportar.csv`) return read ? [exportCsv, which] : null;
    }
    if (path === '/api/gestores-centro-custo') return read ? [managerList] : method === 'PUT' ? [managerSet, null, 'edit'] : null;
    if (path === '/api/gestores-centro-custo/candidatos') return read ? [managerCandidates] : null;
    if (path === '/api/gestores-centro-custo/exportar.csv') return read ? [managerExport] : null;
    if (path === '/api/gestores-centro-custo/retirar') return method === 'POST' ? [managerRemove, null, 'edit'] : null;
    // 1.1-C: uma linha (código do centro de custo da cópia) e o histórico dela.
    // O código vem codificado: registro antigo fora da cópia (texto livre do b1) pode ter espaço.
    const manager = /^\/api\/gestores-centro-custo\/([^/]{1,600})(\/historico)?$/.exec(path);
    if (manager) return read ? [manager[2] ? managerHistory : managerDetail, safeDecode(manager[1])] : null;
    const parts = path.split('/'); // ['', 'api', 'aprovacoes', id, 'decisao'|'perguntas'?, pergunta?, 'resposta'?]
    if (parts.length < 4 || parts.length > 7 || parts[1] !== 'api' || parts[2] !== 'aprovacoes' || !ID_PATTERN.test(parts[3])) return null;
    if (parts.length === 4) return read ? [detail, parts[3]] : null;
    if (method !== 'POST') return null;
    if (parts.length === 5) return parts[4] === 'decisao' ? [decide, parts[3]] : parts[4] === 'perguntas' ? [ask, parts[3]] : null;
    return parts.length === 7 && parts[4] === 'perguntas' && ID_PATTERN.test(parts[5]) && parts[6] === 'resposta'
      ? [answer, [parts[3], parts[5]]]
      : null;
  }

  return async function approvalRoutes(request, response, next) {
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
      const [handler, id, action] = route;
      if (action) await authorizer.ensure(identity, 'cost-center-managers', action); // permissão primeiro (403 antes de 400)
      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
