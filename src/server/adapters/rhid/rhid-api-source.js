// Onda 2 / B2b — Origem REAL do ponto pelo RHiD (ControlID; D28 decidida em 09/11): API "RHiD API" (base
// https://rhid.com.br/v2/api.svc), login por e-mail e senha de um operador → JWT no Authorization. SOMENTE LEITURA, no
// padrão do P2P (AK-4). NÃO está ligado à composição: nada lê a API até a credencial própria de integração (Fabiano → Control
// iD) e o registro LGPD do ponto (P-151).
// [DECISÃO TÉCNICA DE SEGURANÇA]
// - Toda chamada passa por assertAllowedCall ANTES da rede: escrita, /person/withtemplates e getpicture=true nunca saem.
// - A senha (PF_RHID_SENHA) só vai no corpo do login; o JWT só no header. Nenhum dos dois vai ao log, ao banco, à tela, à
//   trilha nem à mensagem de erro.
// - Pelo menos MIN_INTERVAL_MS entre duas chamadas (limites da API em aberto: pergunta 3 à Control iD); 429 vira
//   RhidRateLimitedError com o Retry-After.
// - Cada chamada vira um evento da trilha (onCall): método, rota, status e duração. Nunca consulta, corpo nem resposta.
// - Resposta 401 com o JWT guardado: um novo login e uma nova tentativa; o segundo 401 para a leitura.
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { RHID_FIELDS, RhidRateLimitedError, RhidSourceUnavailableError, assertAllowedCall, listOf } from '../../core/rhid/rhid-contract.js';

const MAX_BYTES = 20 * 1024 * 1024; // um AFD de 50.000 linhas de 137 posições ≈ 7 MB
const MIN_INTERVAL_MS = 1_100;
const MAX_RETRY_AFTER = 300;

/** Transporte HTTP(S) com tempo sem dados, prazo total e teto de tamanho. */
export function createHttpTransport({ timeoutMs = 30_000 } = {}) {
  return (options) =>
    new Promise((resolve, reject) => {
      const requester = options.protocol === 'http:' ? httpRequest : httpsRequest;
      const { body, ...rest } = options;
      const call = requester({ ...rest, timeout: timeoutMs }, (response) => {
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
            contentType: String(response.headers['content-type'] ?? ''),
            // latin1: o AFD é ASCII e conta posições por byte; o JSON da API não traz acento nos campos usados
            text: Buffer.concat(chunks).toString(/json/i.test(String(response.headers['content-type'] ?? '')) ? 'utf8' : 'latin1'),
          }),
        );
        response.on('error', reject);
      });
      call.on('timeout', () => call.destroy(new Error('tempo esgotado')));
      const deadline = setTimeout(() => call.destroy(new Error('tempo total esgotado')), timeoutMs * 3);
      call.on('close', () => clearTimeout(deadline));
      call.on('error', reject);
      call.end(body);
    });
}

/**
 * @param {{ baseUrl: string, email: string, password: string, domain?: string|null, timeoutMs?: number,
 *           transport?: (options: object) => Promise<{ status: number, retryAfter?: string|null, text: string }>,
 *           now?: () => number, sleep?: (ms: number) => Promise<void>, minIntervalMs?: number, kind?: string,
 *           onCall?: (event: { method: string, route: string, status: number, ms: number }) => void }} config
 */
export function createRhidApiSource({
  baseUrl,
  email,
  password,
  domain = null,
  timeoutMs = 30_000,
  transport = null,
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  minIntervalMs = MIN_INTERVAL_MS,
  kind = 'api',
  onCall = () => {},
}) {
  const base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  const send = transport ?? createHttpTransport({ timeoutMs });
  let lastCall = Number.NEGATIVE_INFINITY;
  let token = null;

  async function pace() {
    const wait = lastCall + minIntervalMs - now();
    if (wait > 0) await sleep(wait);
    lastCall = now();
  }

  async function raw(method, route, { query = null, body = null, auth = true } = {}) {
    const allowed = assertAllowedCall(method, route, query ?? {}, body !== null);
    const url = new URL(allowed, base);
    for (const [key, value] of Object.entries(query ?? {}))
      if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
    await pace();
    const started = now();
    const payload = body === null ? undefined : JSON.stringify(body);
    let response;
    try {
      response = await send({
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method,
        headers: {
          accept: 'application/json, text/plain',
          ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}),
          ...(auth ? { authorization: `Bearer ${token}` } : {}),
        },
        body: payload,
      });
    } catch (error) {
      onCall({ method, route: allowed, status: 0, ms: now() - started });
      throw new RhidSourceUnavailableError(`RHiD: ${allowed} não respondeu (${describe(error)}).`);
    }

    onCall({ method, route: allowed, status: response.status, ms: now() - started });
    if (response.status === 429) throw new RhidRateLimitedError(retryAfterSeconds(response.retryAfter));
    return response;
  }

  async function login() {
    const f = RHID_FIELDS.login;
    const response = await raw('POST', 'login', {
      auth: false,
      body: { [f.email]: email, [f.password]: password, ...(domain ? { [f.domain]: domain } : {}) },
    });
    if (response.status === 401 || response.status === 403) {
      throw new RhidSourceUnavailableError(`RHiD: o login foi recusado (HTTP ${response.status}). Confira PF_RHID_EMAIL e PF_RHID_SENHA.`, {
        status: response.status,
      });
    }

    const json = parse(response.text);
    const value = typeof json === 'string' ? json : json?.[f.token];
    if (response.status !== 200 || typeof value !== 'string' || !/^[\x21-\x7e]{10,8192}$/.test(value)) {
      throw new RhidSourceUnavailableError(`RHiD: o login respondeu HTTP ${response.status} sem o token.`, { status: response.status });
    }

    token = value;
  }

  /** Chamada autenticada; 401 com token guardado → um novo login e uma nova tentativa. */
  async function call(method, route, options = {}) {
    if (token === null) await login();
    let response = await raw(method, route, options);
    if (response.status === 401) {
      token = null;
      await login();
      response = await raw(method, route, options);
    }

    if (response.status !== 200) {
      throw new RhidSourceUnavailableError(`RHiD: ${route} respondeu HTTP ${response.status}.`, { status: response.status });
    }

    return response;
  }

  async function json(method, route, options) {
    const parsed = parse((await call(method, route, options)).text);
    if (parsed === null || typeof parsed !== 'object') throw new RhidSourceUnavailableError(`RHiD: a resposta de ${route} não é JSON.`);
    return parsed;
  }

  return Object.freeze({
    kind,

    /** Equipamentos (REP): id, número de série e fuso. */
    async devices() {
      const f = RHID_FIELDS.device;
      return listOf(await json('GET', 'device'), 'equipamentos').map((item) => ({
        deviceId: String(item?.[f.id] ?? ''),
        serial: item?.[f.serial] === undefined || item?.[f.serial] === null ? null : String(item[f.serial]).slice(0, 30),
        timezone: item?.[f.timezone] === undefined || item?.[f.timezone] === null ? null : String(item[f.timezone]).slice(0, 40),
      }));
    },

    /** Funcionários crus (quem chama confere com parsePerson, que descarta tudo fora do contrato). Nunca getpicture. */
    async persons() {
      return listOf(await json('GET', 'person', { query: { getpicture: 'false' } }), 'funcionários');
    },

    async justificationTypes() {
      return listOf(await json('GET', 'justificationstype'), 'tipos de justificativa');
    },

    /** Justificativas de uma janela de até 90 dias (POST usado como leitura, com o filtro no corpo). */
    async justifications({ from, to }) {
      const f = RHID_FIELDS.justification;
      return listOf(await json('POST', 'justifications', { body: { [f.start]: from, [f.end]: to } }), 'justificativas');
    },

    /** AFD (Portaria 671) de um equipamento a partir de um NSR: texto, lido depois pelo leitor do B2. */
    async afd({ deviceId, nsrFrom, from, to }) {
      const f = RHID_FIELDS.afd;
      const response = await call('GET', 'report/afd/download671', {
        query: { [f.device]: deviceId, [f.nsr]: nsrFrom, [f.from]: from, [f.to]: to },
      });
      return response.text;
    },
  });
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

/** Motivo curto de uma falha de rede, sem dados (nunca a senha nem o token). */
const describe = (error) => String(error?.code ?? error?.message ?? 'erro de rede').slice(0, 80);
