// Onda 2 / B3-B4 (04; 9.1) — API de férias e ausências e dos saldos de férias. Nenhuma regra aqui: escopo, validação, fila e
// trilha ficam no núcleo. A aprovação é na Central (/api/aprovacoes), como todas as outras.
// - GET  /api/ausencias/calendario?mes=aaaa-mm         quem não é esperado no mês (ausência, fila, emenda) e os feriados
// - GET  /api/ausencias/opcoes                         tipos ativos e colaboradores que quem pede alcança
// - GET  /api/ausencias[?pagina&tamanho&ordem&direcao&busca&filtro.*]  ausências aprovadas e pedidos na fila (escopo da
//   pessoa), no contrato do grid padrão (F38)
// - POST /api/ausencias/previa { colaborador, tipo, inicio, fim, anexo? }   dias contados, avisos e erros (nada é gravado)
// - POST /api/ausencias        { colaborador, tipo, inicio, fim, anexo? }   vira pedido na Central → 202
// - POST /api/ausencias/anexos (bytes: PDF, JPG ou PNG; até 10 MB)          anexo em espera → 201 { id }
// - GET  /api/ausencias/anexos/:id                     o anexo: só com "Ver CID e anexo do atestado" (RH e DP; Tadeu, 10/12)
//   e alcançando a ausência ou o pedido; sem a permissão, 404 (não revela que existe)
// - GET  /api/saldos-ferias[?…grid]                    saldos, disponível e alerta (todos ou a equipe), no grid padrão (F38)
// - POST /api/saldos-ferias/planilha[?enviar=1]        prévia da planilha do DP; com enviar=1, vira pedido (DP) → 202
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { MAX_ATTACHMENT_BYTES } from '../core/absences/absence-engine.js';
import { BALANCE_MODULE } from '../core/absences/vacation-balance-service.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { MAX_UPLOAD_BYTES } from './import-routes.js';
import { csvTableReader, decodeCsvBytes } from '../adapters/csv/csv-table-reader.js';
import { xlsxTableReader } from '../adapters/xlsx/xlsx-table-reader.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '20kb', strict: true, type: 'application/json' });
const readAttachmentBody = express.raw({ type: () => true, limit: MAX_ATTACHMENT_BYTES + 1024 });
const readSheetBody = express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'application/octet-stream'];
const SHEET_TYPES = ['text/csv', 'application/octet-stream', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const REQUEST_FIELDS = ['colaborador', 'tipo', 'inicio', 'fim', 'anexo'];
const isSpreadsheet = (bytes) => bytes.length >= 4 && (bytes.readUInt32LE(0) === 0x04034b50 || bytes.readUInt32BE(0) === 0xd0cf11e0);

export const toApiColumn = (column) => ({
  chave: column.key,
  rotulo: column.label,
  tipo: { text: 'texto', date: 'data', list: 'lista', number: 'numero', datetime: 'datahora' }[column.type],
  classificavel: column.sortable,
  filtro: column.filter,
  pesquisavel: column.searchable,
  principal: column.principal,
  semQuebra: column.nowrap,
  secundaria: column.secondary,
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
export const gridBody = (result) => ({
  colunas: result.columns.map(toApiColumn),
  itens: result.rows,
  pagina: result.page,
  tamanho: result.pageSize,
  total: result.total,
  ordem: { coluna: result.sort.key, direcao: result.sort.direction },
  podeExportar: false, // sem a ação "exportar" nestes módulos (nenhum pedido de CSV até aqui)
});
export const searchParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

class UnsupportedMediaError extends Error {}
class TooLargeError extends Error {}

const inputOf = (body) => ({
  collaboratorId: body.colaborador,
  typeId: body.tipo,
  from: body.inicio,
  to: body.fim,
  attachmentId: body.anexo ?? null,
});

/** @param {{ absenceService: object, balanceService: object, authorizer: object, logger?: object }} deps */
export function createAbsenceRoutes({ absenceService, balanceService, authorizer, logger = { info() {} } }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: error.message || 'Envie os dados em JSON.' });
    } else if (error instanceof TooLargeError) {
      sendJson(response, 413, { error: error.message });
    } else if (error instanceof ValidationError) {
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: item.field ?? null,
        mensagem: item.message,
      }));
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code, erros });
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
      if (!REQUEST_FIELDS.includes(key)) throw new ValidationError('unknown-field', 'Campo inválido.', { field: key });
    }

    return body;
  }

  async function readRaw(request, response, types, reader, tooLarge, unsupported) {
    const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!types.includes(type)) throw new UnsupportedMediaError(unsupported);
    try {
      await new Promise((resolve, reject) => reader(request, response, (error) => (error ? reject(error) : resolve())));
    } catch (error) {
      if (error?.type === 'entity.too.large') throw new TooLargeError(tooLarge);
      throw new ValidationError('invalid-body', 'Não foi possível ler o arquivo enviado.', { field: 'arquivo' });
    }

    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    if (bytes.length === 0) throw new ValidationError('empty-file', 'O arquivo está vazio.', { field: 'arquivo' });
    return bytes;
  }

  async function options(_request, response, identity) {
    const result = await absenceService.options(identity);
    sendJson(response, 200, {
      tipos: result.types.map((type) => ({
        id: type.id,
        nome: type.name,
        exigeAnexo: type.requiresAttachment,
        usaSaldoFerias: type.usesVacationBalance,
        contagem: type.countMode,
        primeiraAprovacao: type.firstApprover,
      })),
      colaboradores: result.collaborators.map((item) => ({ id: item.id, nome: item.name, centroCusto: item.costCenter })),
      anexoMaximoBytes: result.maxAttachmentBytes,
    });
  }

  async function list(request, response, identity) {
    sendJson(response, 200, gridBody(await absenceService.grid(identity, searchParams(request))));
  }

  async function calendar(request, response, identity) {
    const result = await absenceService.calendar(identity, searchParams(request).get('mes') ?? '');
    sendJson(response, 200, {
      mes: result.month,
      de: result.from,
      ate: result.to,
      noEscopo: result.inScope,
      feriados: result.holidays.map((item) => ({ dia: item.date, nomes: item.names })),
      pessoas: result.people.map((person) => ({
        id: person.id,
        nome: person.name,
        centroCusto: person.costCenter,
        itens: person.entries.map((entry) => ({ de: entry.from, ate: entry.to, tipo: entry.kind, rotulo: entry.label })),
      })),
    });
  }

  async function preview(request, response, identity) {
    const result = await absenceService.preview(identity, inputOf(await readBody(request, response)));
    sendJson(response, 200, {
      ok: result.ok,
      dias: result.days,
      contagem: result.breakdown
        ? {
            corridos: result.breakdown.calendarDays,
            fimDeSemana: result.breakdown.weekendDays,
            feriados: result.breakdown.holidayDays,
            emendados: result.breakdown.bridgeDays,
            uteis: result.breakdown.businessDays,
          }
        : null,
      saldo: result.balanceDays,
      erros: result.errors.map((item) => ({ campo: item.field, codigo: item.code, mensagem: item.message })),
      avisos: result.notices.map((item) => ({ codigo: item.code, mensagem: item.message })),
    });
  }

  async function submit(request, response, identity) {
    await absenceService.submit(identity, inputOf(await readBody(request, response)), response.locals.correlationId);
  }

  async function upload(request, response, identity) {
    await absenceService.options(identity); // 403 antes de ler o arquivo
    const bytes = await readRaw(
      request,
      response,
      ATTACHMENT_TYPES,
      readAttachmentBody,
      'O anexo passa de 10 MB.',
      'Envie o anexo em PDF, JPG ou PNG.',
    );
    const file = await absenceService.uploadAttachment(identity, new Uint8Array(bytes));
    sendJson(response, 201, { id: file.id, tipo: file.mediaType, tamanho: file.size });
  }

  async function download(_request, response, identity, id) {
    const file = await absenceService.attachment(identity, id, response.locals.correlationId);
    response
      .status(200)
      .set({
        'content-type': file.mediaType,
        'content-disposition': `attachment; filename="anexo.${file.extension}"`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      })
      .end(Buffer.from(file.bytes));
  }

  async function balances(request, response, identity) {
    const result = await balanceService.grid(identity, searchParams(request));
    sendJson(response, 200, { ...gridBody(result), limite: result.limit, limiteNota: result.limitNote });
  }

  async function balanceSheet(request, response, identity) {
    await authorizer.ensure(identity, BALANCE_MODULE, 'create'); // 403 antes de ler o arquivo
    const bytes = await readRaw(
      request,
      response,
      SHEET_TYPES,
      readSheetBody,
      'O arquivo passa de 1 MB.',
      'Envie a planilha em CSV (UTF-8) ou Excel (.xlsx).',
    );
    const table = isSpreadsheet(bytes) ? xlsxTableReader.read(new Uint8Array(bytes)) : csvTableReader.read(decodeCsvBytes(bytes));
    const url = new URL(request.originalUrl ?? request.url, 'http://local');
    if (url.searchParams.get('enviar') === '1') {
      let fileName;
      try {
        fileName = decodeURIComponent(String(request.headers['x-nome-arquivo'] ?? ''));
      } catch {
        fileName = '';
      }

      await balanceService.submitLoad(identity, table, fileName, response.locals.correlationId);
      return;
    }

    const result = await balanceService.preview(identity, table);
    logger.info('Saldos de férias: prévia da planilha.', {
      userId: identity.userId,
      linhas: result.totals.linhas,
      erros: result.totals.erros,
    });
    sendJson(response, 200, {
      linhas: result.rows.map((row) => ({
        linha: row.line,
        colaborador: row.colaborador,
        cpf: row.cpf,
        empresa: row.empresa,
        dias: row.dias,
        dataReferencia: row.dataReferencia,
        anterior: row.anterior,
        situacao: row.status,
        erro: row.error,
      })),
      totais: result.totals,
    });
  }

  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/ausencias/opcoes') return read ? [options] : null;
    if (path === '/api/ausencias/calendario') return read ? [calendar] : null;
    if (path === '/api/ausencias') return read ? [list] : method === 'POST' ? [submit] : null;
    if (path === '/api/ausencias/previa') return method === 'POST' ? [preview] : null;
    if (path === '/api/ausencias/anexos') return method === 'POST' ? [upload] : null;
    const file = /^\/api\/ausencias\/anexos\/([^/]+)$/.exec(path);
    if (file && ID_PATTERN.test(file[1])) return read ? [download, file[1]] : null;
    if (path === '/api/saldos-ferias') return read ? [balances] : null;
    if (path === '/api/saldos-ferias/planilha') return method === 'POST' ? [balanceSheet] : null;
    return null;
  }

  return async function absenceRoutes(request, response, next) {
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
