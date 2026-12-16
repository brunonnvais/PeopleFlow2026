// Onda 2 / B5 (05) — API do ponto: arquivo de marcações (só fictício até a P-151), linha do tempo, ocorrências e
// justificativas. Nenhuma regra aqui: escopo, validação, fila e trilha ficam no núcleo. A aprovação é na Central.
// - GET  /api/ponto/colaboradores                      quem a pessoa alcança (para escolher a linha do tempo)
// - GET  /api/ponto/colaboradores/:id?de&ate            linha do tempo do colaborador (até 62 dias)
// - GET  /api/ponto/ocorrencias[?de&ate&…grid]          faltas, atrasos e marcações ímpares do escopo, no grid padrão (F38)
// - GET  /api/ponto/motivos                             motivos ativos de justificativa (cadastro do RH)
// - POST /api/ponto/justificativas { colaborador, dia, ocorrencia, motivo }   vira pedido na Central (DP) → 202
// - POST /api/ponto/arquivos?origem=ficticio[&enviar=1]  texto do AFD/AEJ: prévia; com enviar=1, vira pedido (DP) → 202
// - GET  /api/ponto/leitura-rhid                      NSI-12: situação da leitura do RHiD (origem, LGPD, últimas leituras)
// - POST /api/ponto/leitura-rhid                      NSI-12: "Ler agora" (201); desligada ou sem o registro LGPD → 409
import express from 'express';
import { AEJ_ABSENCE_CODES } from '../core/time-clock/aej-reader.js';
import { AccessDeniedError, ConcurrencyError, NotFoundError, PendingDecisionError, ValidationError } from '../core/shared/errors.js';
import { MAX_PUNCH_FILE_BYTES, PUNCH_MODULE } from '../core/time-clock/punch-import.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { RhidReadRunningError } from '../core/rhid/rhid-sync-service.js';
import { gridBody, searchParams } from './absence-routes.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '10kb', strict: true, type: 'application/json' });
const readFileBody = express.raw({ type: () => true, limit: MAX_PUNCH_FILE_BYTES });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const JUSTIFICATION_FIELDS = ['colaborador', 'dia', 'ocorrencia', 'motivo'];
const FILE_TYPES = ['text/plain', 'text/csv', 'application/octet-stream'];
/** Origem do arquivo no endereço → origem do núcleo. Só "ficticio" passa sem o registro LGPD do ponto (P-151). */
const ORIGINS = Object.freeze({ ficticio: 'synthetic', rhid: 'rhid-file', flit: 'flit-file' });

class UnsupportedMediaError extends Error {}
class TooLargeError extends Error {}

/** @param {{ timeRecordService: object, punchImportService: object, rhidSync?: object|null, authorizer: object, logger?: object }} deps */
export function createTimeRecordRoutes({ timeRecordService, punchImportService, rhidSync = null, authorizer, logger = { info() {} } }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (
      error instanceof RhidReadRunningError ||
      (error instanceof ValidationError && ['rhid-off', 'rhid-lgpd-pending'].includes(error.code))
    ) {
      sendJson(response, 409, { error: error.message, codigo: error.code });
      return;
    }

    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: error.message || 'Envie os dados em JSON.' });
    } else if (error instanceof TooLargeError) {
      sendJson(response, 413, { error: error.message });
    } else if (error instanceof ValidationError) {
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: item.field ?? null,
        mensagem: item.message ?? error.message,
        ...(item.line ? { linha: item.line } : {}),
      }));
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code, erros });
    } else if (error instanceof PendingDecisionError) {
      sendJson(response, 422, { error: error.message, codigo: error.code });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'Os dados mudaram desde que você abriu. Recarregue a página.', codigo: 'conflito' });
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
    for (const key of Object.keys(body)) {
      if (!JUSTIFICATION_FIELDS.includes(key)) throw new ValidationError('unknown-field', 'Campo inválido.', { field: key });
    }

    return body;
  }

  const periodOf = (request) => {
    const params = searchParams(request);
    return { from: params.get('de') || null, to: params.get('ate') || null };
  };

  const presentDay = (day) => ({
    dia: day.date,
    diaDaSemana: day.weekday,
    diaDeTrabalho: day.workday,
    // P-150: horário contratual do AEJ (04) e o que o AEJ apontou no dia (07), pelo nome do código da norma
    horario: day.schedule ? day.schedule.pairs.map((pair) => `${pair.entry}–${pair.exit}`) : null,
    apontadoNoAej: (day.aejAbsences ?? []).map((code) => AEJ_ABSENCE_CODES[code] ?? `código ${code}`),
    marcacoes: day.punches.map((punch) => punch.time),
    ausencia: day.absence?.typeName ?? null,
    feriados: day.holidays,
    emenda: day.bridge ? { tipoEfeito: day.bridge.effectName, geraFalta: day.bridge.generatesAbsence } : null,
    coberto: day.covered,
    ocorrencias: day.occurrences.map((item) => ({ tipo: item.kind, rotulo: item.label, situacao: item.situation })),
  });

  async function people(_request, response, identity) {
    const result = await timeRecordService.people(identity);
    sendJson(response, 200, { colaboradores: result.map((item) => ({ id: item.id, nome: item.name, centroCusto: item.costCenter })) });
  }

  async function timeline(request, response, identity, id) {
    const { from, to } = periodOf(request);
    const result = await timeRecordService.timeline(identity, id, from, to);
    sendJson(response, 200, {
      colaborador: {
        id: result.collaborator.id,
        nome: result.collaborator.name,
        centroCusto: result.collaborator.costCenter,
        dispensado: result.collaborator.exempt === true, // ponto (Bruno, 11/12)
      },
      regras: result.regras,
      dias: result.days.map(presentDay),
    });
  }

  async function occurrences(request, response, identity) {
    // o período (de/ate) não é parâmetro do grid: sai antes da leitura do grid (que recusa o que não conhece)
    const entries = new URLSearchParams([...searchParams(request)].filter(([key]) => key !== 'de' && key !== 'ate'));
    const result = await timeRecordService.grid(identity, entries, periodOf(request));
    sendJson(response, 200, { ...gridBody(result), de: result.from, ate: result.to, regras: result.regras });
  }

  async function reasons(_request, response, identity) {
    sendJson(response, 200, {
      motivos: (await timeRecordService.reasons(identity)).map((item) => ({ id: item.id, nome: item.name })),
      validador: timeRecordService.validatorLabel, // AM-12: DP (padrão) ou RH
    });
  }

  async function justify(request, response, identity) {
    const body = await readBody(request, response);
    await timeRecordService.justify(
      identity,
      { collaboratorId: body.colaborador, date: body.dia, kind: body.ocorrencia, reasonId: body.motivo },
      response.locals.correlationId,
    );
  }

  async function punchFile(request, response, identity) {
    await authorizer.ensure(identity, PUNCH_MODULE, 'create'); // 403 antes de ler o arquivo
    const params = searchParams(request);
    const origin = ORIGINS[params.get('origem') ?? ''] ?? '';
    const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!FILE_TYPES.includes(type)) throw new UnsupportedMediaError('Envie o arquivo AFD, AEJ ou o CSV da ponte do FLIT (texto).');
    try {
      await new Promise((resolve, reject) => readFileBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch (error) {
      if (error?.type === 'entity.too.large') throw new TooLargeError('O arquivo passa do tamanho máximo.');
      throw new ValidationError('invalid-body', 'Não foi possível ler o arquivo enviado.', { field: 'arquivo' });
    }

    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    // AFD/AEJ da Portaria 671: texto (o leitor confere o layout); latin1 preserva cada byte numa posição (posições fixas)
    // CSV da ponte do FLIT (B6): sem empregador no arquivo, a empresa do grupo vem da tela (empresa=código)
    const source = { content: bytes.toString('latin1'), origin, companyCode: params.get('empresa') || null };
    if (params.get('enviar') === '1') {
      await punchImportService.submit(identity, source, response.locals.correlationId);
      return;
    }

    const result = await punchImportService.preview(identity, source);
    logger.info('Ponto: prévia do arquivo.', { userId: identity.userId, ok: result.ok, marcacoes: result.totals?.punches ?? 0 });
    sendJson(response, 200, {
      tipo: result.kind.toUpperCase(),
      jaImportadoEm: result.alreadyImportedAt,
      ok: result.ok,
      empresa: result.company?.code ?? null,
      totais: result.totals,
      naoEncontrados: result.notFound,
      erros: result.errors.map((item) => ({ linha: item.line, codigo: item.code, mensagem: item.message })),
      avisos: (result.notices ?? []).map((item) => ({ linha: item.line ?? null, codigo: item.code, mensagem: item.message })),
    });
  }

  async function companyList(_request, response, identity) {
    const result = await punchImportService.companies(identity);
    sendJson(response, 200, { empresas: result.map((item) => ({ codigo: item.code, nome: item.name })) });
  }

  const presentRhidRun = (run) => ({
    id: run.id,
    origem: run.source,
    de: run.windowFrom,
    ate: run.windowTo,
    inicio: run.startedAt,
    fim: run.finishedAt,
    situacao: run.status,
    quantidades: run.counts,
    falhas: run.failures,
    mensagem: run.message,
  });

  async function rhidStatus(_request, response, identity) {
    const status = await rhidSync.status(identity);
    sendJson(response, 200, {
      configurada: status.configured,
      origem: status.source,
      lgpd: { exigido: status.lgpd.required, pronto: status.lgpd.ready, faltando: status.lgpd.missing },
      podeLer: status.canRun,
      leituras: status.runs.map(presentRhidRun),
    });
  }

  async function rhidRun(_request, response, identity) {
    sendJson(response, 201, presentRhidRun(await rhidSync.run(identity)));
  }

  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/ponto/colaboradores') return read ? [people] : null;
    const person = /^\/api\/ponto\/colaboradores\/([^/]+)$/.exec(path);
    if (person && ID_PATTERN.test(person[1])) return read ? [timeline, person[1]] : null;
    if (path === '/api/ponto/ocorrencias') return read ? [occurrences] : null;
    if (path === '/api/ponto/motivos') return read ? [reasons] : null;
    if (path === '/api/ponto/justificativas') return method === 'POST' ? [justify] : null;
    if (path === '/api/ponto/arquivos') return method === 'POST' ? [punchFile] : null;
    if (path === '/api/ponto/empresas') return read ? [companyList] : null;
    if (path === '/api/ponto/leitura-rhid' && rhidSync) return read ? [rhidStatus] : method === 'POST' ? [rhidRun] : null;
    return null;
  }

  return async function timeRecordRoutes(request, response, next) {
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
      const [handler, id] = route;
      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
