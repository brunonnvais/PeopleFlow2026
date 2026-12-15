// AK-4 (Bruno, 26/11) — Origem REAL dos eventos de acesso: a API do P2P v1 (D27; documentação do Jefferson, fora do Git).
//   GET <base>/health            → { status: "ok" } (sem chave; não abre o banco)
//   GET <base>/units             → { data: [ { unit_id, code, name } ], pagination }
//   GET <base>/access-points     → { data: [ pontos ], pagination }
//   GET <base>/access-events?occurred_from&occurred_to&unit_id&limit[&cursor] → { data: [ eventos ], pagination }
// Só leitura. Unidade 27 de produção, dados reais (AK-1): a leitura só pode ser ligada depois de o encarregado aprovar o
// tratamento pela tela (AK-6). Este adaptador NÃO está ligado à composição: nada lê a API até a próxima etapa.
// [DECISÃO TÉCNICA DE SEGURANÇA]
// - A chave (PF_P2P_TOKEN) vai só no header Authorization: nunca no log, no banco, na tela, nem na mensagem de erro.
// - include_vehicle nunca é enviado (padrão 0): a placa não sai da API (minimização).
// - Pelo menos MIN_INTERVAL_MS entre duas chamadas (60 por minuto é o limite da chave); 429 vira P2pRateLimitedError com o
//   Retry-After, e quem lê decide esperar.
import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { P2pRateLimitedError, P2pSourceUnavailableError } from '../../core/p2p/p2p-contract.js';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_ITEMS = 500; // o maior limit aceito pela API
const MIN_INTERVAL_MS = 1_100; // um pouco acima de 1 s: nunca mais de 60 chamadas no minuto
const MAX_RETRY_AFTER = 300;

/** Instante → ISO 8601 no horário de Brasília (-03:00, sem horário de verão desde 2019), como a API documenta. */
export function toP2pInstant(date) {
  const shifted = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return `${shifted.toISOString().slice(0, 19)}-03:00`;
}

/** Transporte HTTP(S) com tempo sem dados, prazo total e teto de tamanho. Devolve status, Retry-After e o texto. */
export function createHttpTransport({ caFile = null, timeoutMs = 20_000 } = {}) {
  const ca = caFile ? readFileSync(caFile) : undefined;
  return (options) =>
    new Promise((resolve, reject) => {
      const requester = options.protocol === 'http:' ? httpRequest : httpsRequest;
      const call = requester({ ...options, ...(ca ? { ca } : {}), timeout: timeoutMs }, (response) => {
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BYTES) call.destroy(new Error('resposta grande demais'));
          else chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            retryAfter: response.headers['retry-after'] ?? null,
            text: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', reject);
      });
      call.on('timeout', () => call.destroy(new Error('tempo esgotado')));
      const deadline = setTimeout(() => call.destroy(new Error('tempo total esgotado')), timeoutMs * 3);
      call.on('close', () => clearTimeout(deadline));
      call.on('error', reject);
      call.end();
    });
}

/**
 * @param {{ baseUrl: string, token: string, unitId: string, caFile?: string|null, timeoutMs?: number,
 *           transport?: (options: object) => Promise<{ status: number, retryAfter?: string|null, text: string }>,
 *           now?: () => number, sleep?: (ms: number) => Promise<void>, minIntervalMs?: number, kind?: string }} config
 */
export function createP2pApiSource({
  baseUrl,
  token,
  unitId,
  caFile = null,
  timeoutMs = 20_000,
  transport = null,
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  minIntervalMs = MIN_INTERVAL_MS,
  kind = 'api',
}) {
  const base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  const send = transport ?? createHttpTransport({ caFile, timeoutMs });
  let lastCall = Number.NEGATIVE_INFINITY;

  /** Espaça as chamadas: nunca mais de uma a cada minIntervalMs. */
  async function pace() {
    const wait = lastCall + minIntervalMs - now();
    if (wait > 0) await sleep(wait);
    lastCall = now();
  }

  async function get(route, query = null, { auth = true } = {}) {
    const url = new URL(route, base);
    if (query)
      for (const [key, value] of Object.entries(query)) if (value !== null && value !== undefined) url.searchParams.set(key, value);
    await pace();
    let response;
    try {
      response = await send({
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: { accept: 'application/json', ...(auth ? { authorization: `Bearer ${token}` } : {}) },
      });
    } catch (error) {
      throw new P2pSourceUnavailableError(`P2P: não respondeu (${describe(error)}).`);
    }

    const json = parse(response.text);
    if (response.status === 200) {
      if (json === null || typeof json !== 'object') throw new P2pSourceUnavailableError('P2P: a resposta não é JSON.');
      return json;
    }

    const code = typeof json?.error?.code === 'string' ? json.error.code.slice(0, 40) : null;
    const requestId = typeof json?.error?.request_id === 'string' ? json.error.request_id.slice(0, 60) : null;
    const reference = [code, requestId && `pedido ${requestId}`].filter(Boolean).join(', ');
    const suffix = reference === '' ? '' : ` (${reference})`;
    if (response.status === 429) throw new P2pRateLimitedError(retryAfterSeconds(response.retryAfter));
    if (response.status === 401) {
      throw new P2pSourceUnavailableError(`P2P: a chave foi recusada (HTTP 401)${suffix}. Confira PF_P2P_TOKEN.`, { status: 401 });
    }
    if (response.status === 403) {
      throw new P2pSourceUnavailableError(`P2P: a unidade está fora da chave (HTTP 403)${suffix}. Confira PF_P2P_UNIDADE.`, {
        status: 403,
      });
    }

    throw new P2pSourceUnavailableError(`P2P: a leitura respondeu HTTP ${response.status}${suffix}.`, { status: response.status });
  }

  const listOf = (json, label) => {
    if (!Array.isArray(json.data)) throw new P2pSourceUnavailableError(`P2P: a resposta de ${label} não trouxe a lista ("data").`);
    if (json.data.length > MAX_ITEMS) throw new P2pSourceUnavailableError(`P2P: ${label} passou de ${MAX_ITEMS} itens numa página.`);
    return json.data;
  };

  return Object.freeze({
    kind,
    unitId,

    async health() {
      try {
        const json = await get('health', null, { auth: false });
        return json.status === 'ok';
      } catch (error) {
        if (error instanceof P2pSourceUnavailableError) return false;
        throw error;
      }
    },

    async units() {
      return listOf(await get('units'), 'unidades').map((unit) => ({
        unitId: String(unit?.unit_id ?? ''),
        code: String(unit?.code ?? ''),
        name: String(unit?.name ?? ''),
      }));
    },

    /** Pontos (faixas) crus; quem chama confere com parseAccessPoint. Lê todas as páginas (são poucas dezenas). */
    async accessPoints() {
      const points = [];
      let cursor = null;
      for (let page = 0; page < 50; page += 1) {
        const json = await get('access-points', { unit_id: unitId, cursor });
        points.push(...listOf(json, 'pontos de acesso'));
        cursor = nextCursorOf(json);
        if (cursor === null) return points;
      }

      throw new P2pSourceUnavailableError('P2P: os pontos de acesso passaram de 50 páginas.');
    },

    /** Uma página de eventos. Na página seguinte, os mesmos filtros e o cursor recebido (exigência da API). */
    async accessEventsPage({ from, to, cursor = null, limit = MAX_ITEMS }) {
      const json = await get('access-events', {
        occurred_from: toP2pInstant(from),
        occurred_to: toP2pInstant(to),
        unit_id: unitId,
        limit: String(Math.min(Math.max(1, limit), MAX_ITEMS)),
        cursor,
      });
      const items = listOf(json, 'eventos');
      const nextCursor = nextCursorOf(json);
      return { items, nextCursor, hasMore: nextCursor !== null };
    },
  });
}

function nextCursorOf(json) {
  const pagination = json?.pagination;
  const cursor = pagination?.next_cursor;
  if (pagination?.has_more !== true) return null;
  if (typeof cursor !== 'string' || cursor === '' || cursor.length > 2_000) {
    throw new P2pSourceUnavailableError('P2P: has_more sem um next_cursor válido.');
  }

  return cursor;
}

function retryAfterSeconds(value) {
  const seconds = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(seconds) || seconds < 1) return 60;
  return Math.min(seconds, MAX_RETRY_AFTER);
}

const parse = (value) => {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

/** Motivo curto de uma falha de rede, sem dados (nunca a chave). */
const describe = (error) => String(error?.code ?? error?.message ?? 'erro de rede').slice(0, 80);
