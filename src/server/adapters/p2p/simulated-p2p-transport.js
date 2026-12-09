// AK-4 (Bruno, 26/11) — SIMULADOR da API do P2P v1. Dados 100% FICTÍCIOS (matrículas, locais, faixas e unidade inventados).
// Não é a integração: é a origem dos testes e do desenvolvimento, já que a API só lê a unidade 27 de produção (AK-1) e não há
// base com eventos de teste. Responde EXATAMENTE como a API documentada (mesmo JSON, cursor opaco amarrado aos filtros, 400,
// 401, 403, 422 e 429 com Retry-After) e entra no adaptador real como "transporte", para exercitar o mesmo caminho.
// Cenários: residente com matrícula, a MESMA matrícula em dois locais (AK-5: matrícula repetida entre empresas), convite sem
// matrícula, negado, desconhecido, veículo com placa (o adaptador tem de descartá-la) e evento atrasado (horário antigo, id novo).

export const SIMULATED_UNIT = '90';
const UNIT_NAME = 'Unidade Fictícia';
const DAY = 24 * 60 * 60 * 1000;
const MAX_WINDOW = 7 * DAY;

const POINTS = [
  {
    access_point_id: 'fx-9001',
    code: 'CATRACA FICTICIA A ENTRADA',
    name: 'CATRACA FICTICIA A ENTRADA',
    direction: 'entry',
    passage: 'pedestrian',
  },
  {
    access_point_id: 'fx-9002',
    code: 'CATRACA FICTICIA A SAIDA',
    name: 'CATRACA FICTICIA A SAIDA',
    direction: 'exit',
    passage: 'pedestrian',
  },
  { access_point_id: 'fx-9003', code: 'PORTARIA FICTICIA B', name: 'PORTARIA FICTICIA B', direction: 'unknown', passage: 'pedestrian' },
  { access_point_id: 'fx-9004', code: 'CANCELA FICTICIA', name: 'CANCELA FICTICIA', direction: 'entry', passage: 'vehicle' },
];

/** [id do log, horário (-03:00), pessoa, matrícula, local, ponto, sentido, resultado, passagem, placa] */
const INITIAL = [
  ['resident-1001', '2026-11-16T07:58:00-03:00', 'person-501', '9001', 'LOCAL-FICT-A', 'fx-9001', 'entry', 'granted', 'pedestrian'],
  ['resident-1002', '2026-11-16T12:01:00-03:00', 'person-501', '9001', 'LOCAL-FICT-A', 'fx-9002', 'exit', 'granted', 'pedestrian'],
  ['resident-1003', '2026-11-16T08:10:00-03:00', 'person-502', '9002', 'LOCAL-FICT-A', 'fx-9001', 'entry', 'granted', 'pedestrian'],
  // AK-5: a matrícula 9003 existe em duas empresas fictícias; o local da passagem desempata
  ['resident-1004', '2026-11-16T08:20:00-03:00', 'person-503', '9003', 'LOCAL-FICT-A', 'fx-9001', 'entry', 'granted', 'pedestrian'],
  ['resident-1005', '2026-11-16T08:25:00-03:00', 'person-504', '9003', 'LOCAL-FICT-B', 'fx-9003', 'entry', 'granted', 'pedestrian'],
  ['resident-1006', '2026-11-16T08:30:00-03:00', 'person-505', '9004', 'LOCAL-FICT-A', 'fx-9001', 'entry', 'denied', 'pedestrian'],
  ['resident-1007', '2026-11-16T08:31:00-03:00', 'person-505', '9004', 'LOCAL-FICT-A', 'fx-9001', 'entry', 'unknown', 'pedestrian'],
  ['resident-1008', '2026-11-16T09:00:00-03:00', 'person-506', null, 'LOCAL-FICT-B', 'fx-9003', 'unknown', 'granted', 'pedestrian'],
  ['invite-2001', '2026-11-16T10:00:00-03:00', 'invite-301', null, 'LOCAL-FICT-B', 'fx-9003', 'entry', 'granted', 'pedestrian'],
  ['invite-2002', '2026-11-16T10:05:00-03:00', null, null, 'LOCAL-FICT-B', null, 'unknown', 'unknown', 'pedestrian'],
  ['resident-1009', '2026-11-16T07:40:00-03:00', 'person-507', '9005', 'LOCAL-FICT-A', 'fx-9004', 'entry', 'granted', 'vehicle', 'FIC0A00'],
  ['resident-1010', '2026-11-17T07:55:00-03:00', 'person-501', '9001', 'LOCAL-FICT-A', 'fx-9001', 'entry', 'granted', 'pedestrian'],
  ['resident-1011', '2026-11-18T08:02:00-03:00', 'person-502', '9002', 'LOCAL-FICT-A', 'fx-9001', 'entry', 'granted', 'pedestrian'],
  ['resident-1012', '2026-11-20T17:30:00-03:00', 'person-502', '9002', 'LOCAL-FICT-A', 'fx-9002', 'exit', 'granted', 'pedestrian'],
  ['resident-1013', '2026-11-24T08:00:00-03:00', 'person-503', '9003', 'LOCAL-FICT-A', 'fx-9001', 'entry', 'granted', 'pedestrian'],
];

const event = ([id, at, person, registration, local, point, direction, result, passage, plate = null]) => ({
  event_id: id,
  occurred_at: at,
  person: { p2p_person_id: person, external_employee_id: registration },
  unit_id: SIMULATED_UNIT,
  unit_name: UNIT_NAME,
  local,
  access_point_id: point,
  direction,
  result,
  passage,
  vehicle: passage === 'vehicle' ? { plate } : null,
});

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = (value) => {
  try {
    return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
};

/**
 * @param {{ token: string, now?: () => number, perMinute?: number, extraEvents?: () => Promise<object[]>|object[] }} options
 *   token: a chave FICTÍCIA que o simulador aceita (gerada no teste ou no desenvolvimento; nunca a real).
 *   extraEvents: Onda 3 / O3-3 — eventos fictícios a mais, no formato da API, consultados a cada página (ex.: o "dia de
 *   hoje" do desenvolvimento, simulated-p2p-day.js). Devem vir na mesma ordem a cada chamada (o cursor é a posição).
 */
export function createSimulatedP2pTransport({ token, now = () => Date.now(), perMinute = 60, extraEvents = () => [] }) {
  const events = INITIAL.map(event);
  const calls = [];
  let unavailable = false;
  let rejectNext = null;

  const reply = (status, json, retryAfter = null) => ({ status, retryAfter, text: JSON.stringify(json) });
  const error = (status, code, message) => reply(status, { error: { code, message, request_id: `req_sim_${calls.length}` } });
  const page = (data, next) => reply(200, { data, pagination: { limit: 500, next_cursor: next, has_more: next !== null } });

  function rateLimited() {
    const time = now();
    const recent = calls.filter((call) => call.at > time - 60_000);
    if (recent.length <= perMinute) return null;
    const oldest = Math.min(...recent.map((call) => call.at));
    return reply(
      429,
      { error: { code: 'RATE_LIMIT', message: 'Limite de chamadas.', request_id: 'req_sim_rl' } },
      String(Math.ceil((oldest + 60_000 - time) / 1000)),
    );
  }

  async function accessEvents(query) {
    const from = query.get('occurred_from');
    if (!from) return error(400, 'MISSING_DATE', 'occurred_from é obrigatório.');
    const start = Date.parse(from);
    const end = query.get('occurred_to') ? Date.parse(query.get('occurred_to')) : start + MAX_WINDOW;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return error(400, 'INVALID_DATE', 'Data inválida.');
    if (end <= start || end - start > MAX_WINDOW) return error(422, 'INVALID_DATE_RANGE', 'Intervalo de datas inválido.');
    const limit = Number(query.get('limit') ?? 100);
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) return error(400, 'INVALID_LIMIT', 'limit de 1 a 500.');
    if (query.get('include_vehicle') !== null && query.get('include_vehicle') !== '0') {
      return error(400, 'INVALID_QUERY', 'O simulador não serve placa: o PeopleFlow nunca pede include_vehicle.');
    }

    // o cursor guarda a posição na lista (ordem do id do log, como o "último id de cada origem" da API) e os filtros
    const filters = `${from}|${query.get('occurred_to') ?? ''}|${query.get('unit_id') ?? ''}|${limit}`;
    let offset = 0;
    if (query.get('cursor')) {
      const cursor = decode(query.get('cursor'));
      if (cursor === null || cursor.f !== filters || !Number.isInteger(cursor.o)) return error(400, 'INVALID_CURSOR', 'Cursor inválido.');
      offset = cursor.o;
    }

    const matching = [...events, ...(await extraEvents())].filter((item) => {
      const at = Date.parse(item.occurred_at);
      return at >= start && at < end;
    });
    const slice = matching.slice(offset, offset + limit);
    const next = offset + limit < matching.length ? encode({ o: offset + limit, f: filters }) : null;
    return page(slice, next);
  }

  async function transport(options) {
    const url = new URL(options.path, 'http://simulador.invalid');
    const route = url.pathname.split('/').filter(Boolean).at(-1);
    calls.push({ at: now(), route, query: url.search });
    if (unavailable) return error(503, 'UNAVAILABLE_DATABASE', 'Simulador fora do ar.');
    if (route === 'health') return reply(200, { status: 'ok' });
    const limited = rateLimited();
    if (limited) return limited;
    if (rejectNext) {
      const forced = rejectNext;
      rejectNext = null;
      return error(forced.status, forced.code, 'Recusa simulada.');
    }

    if (options.headers?.authorization !== `Bearer ${token}`) return error(401, 'UNAUTHORIZED', 'Token ausente ou inativo.');
    const unit = url.searchParams.get('unit_id');
    if (unit !== null && unit !== '' && unit !== SIMULATED_UNIT) return error(403, 'FORBIDDEN_UNIT', 'Unidade fora da chave.');
    if (route === 'units') return page([{ unit_id: SIMULATED_UNIT, code: SIMULATED_UNIT, name: UNIT_NAME }], null);
    if (route === 'access-points')
      return page(
        POINTS.map((point) => ({ ...point, unit_id: SIMULATED_UNIT, unit_name: UNIT_NAME })),
        null,
      );
    if (route === 'access-events') return await accessEvents(url.searchParams);
    return error(404, 'NOT_FOUND', 'Rota inexistente.');
  }

  return Object.freeze({
    kind: 'simulador',
    transport,
    /** Chamadas recebidas (rota e consulta; nunca o header com a chave). */
    calls: () => calls.map((call) => ({ ...call })),
    /** Evento novo no fim da lista (id novo); com horário antigo, simula o log gravado atrasado. */
    addEvent(fields) {
      events.push({
        ...event(['resident-0', '2026-11-16T08:00:00-03:00', null, null, null, null, 'unknown', 'unknown', 'pedestrian']),
        ...fields,
      });
    },
    setUnavailable(value) {
      unavailable = Boolean(value);
    },
    /** A próxima chamada autenticada responde com este erro (ex.: { status: 422, code: 'INVALID_DATE_RANGE' }). */
    rejectNextWith(status, code) {
      rejectNext = { status, code };
    },
  });
}
