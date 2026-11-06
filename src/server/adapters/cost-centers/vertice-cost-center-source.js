// 1.1-B2 (D26 respondida pela Alessandra, 22/10) — Origem REAL dos centros de custo: a API do Vértice (homologação).
//   POST <base>/api/generate-token { name, password } → token Bearer (não expira)
//   GET  <base>/api/cost-centers/leitura[?alteradoDesde=AAAA-MM-DDTHH:MM:SS]  (horário local, sem fuso; sem o parâmetro: lista
//        completa, com os inativos) → { code, message, data: [ itens planos ] }, sem paginação
// [DECISÃO TÉCNICA DE SEGURANÇA] o token fica só na memória deste processo: nunca no log, no banco, na tela nem na mensagem de
// erro (a mensagem diz o que houve, sem valores). Recusado (401/403) → um novo login e uma nova tentativa; de novo recusado →
// origem indisponível. Qualquer falha (rede, tempo, HTTP, envelope com code ≠ 200, sem "data") = origem indisponível: a
// sincronização registra a falha e nada muda (a próxima tenta de novo).
// 1.1 chave (06/11): a versão nova da API troca o login por uma chave fixa no header X-Api-Key (PF_VERTICE_CHAVE). Com a chave
// não há login nem token; recusada (401/403) = origem indisponível, sem nova tentativa (a chave é fixa). Mesma regra de sigilo do
// token: a chave nunca vai para log, banco, tela ou mensagem. Sem a chave, vale o login de antes (B2).
import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { SourceUnavailableError } from '../../core/cost-centers/cost-center-contract.js';
import { instantToLocal, toContractItem } from './vertice-format.js';

const MAX_ITEMS = 10_000; // proteção: a lista completa tem centenas
const MAX_BYTES = 20 * 1024 * 1024;

class Refused extends Error {}

/**
 * @param {{ baseUrl: string, apiKey?: string|null, user?: string|null, password?: string|null, caFile?: string|null,
 *           timeoutMs?: number, transport?: (options: object, body: string|null) => Promise<{ status: number, text: string }> }} config
 */
export function createVerticeCostCenterSource({
  baseUrl,
  apiKey = null,
  user = null,
  password = null,
  caFile = null,
  timeoutMs = 20_000,
  transport = null,
}) {
  const base = new URL(baseUrl);
  const withKey = typeof apiKey === 'string' && apiKey !== '';
  const ca = caFile ? readFileSync(caFile) : undefined;
  let token = null;

  /** Uma chamada HTTP(S) com tempo limite; devolve status e o texto (até MAX_BYTES). */
  const send =
    transport ??
    ((options, body) =>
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
          response.on('end', () => resolve({ status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
          response.on('error', reject);
        });
        call.on('timeout', () => call.destroy(new Error('tempo esgotado')));
        // revisão: além do tempo sem dados (timeout acima), um prazo TOTAL — uma resposta que pinga devagar não prende a sincronização
        const deadline = setTimeout(() => call.destroy(new Error('tempo total esgotado')), timeoutMs * 3);
        call.on('close', () => clearTimeout(deadline));
        call.on('error', reject);
        if (body !== null) call.write(body);
        call.end();
      }));

  const optionsFor = (path, method, headers) => ({
    protocol: base.protocol,
    hostname: base.hostname,
    port: base.port || undefined,
    path,
    method,
    headers: { accept: 'application/json', ...headers },
  });

  const parse = (text) => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };

  async function login() {
    let response;
    try {
      const body = JSON.stringify({ name: user, password });
      response = await send(
        optionsFor(new URL('api/generate-token', withSlash(base)).pathname, 'POST', {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
        }),
        body,
      );
    } catch (error) {
      throw new SourceUnavailableError(`Vértice: não respondeu ao pedir o acesso (${describe(error)}).`);
    }

    // o token pode vir em JSON ({ token }, { data: { token } }, { data }, { access_token }, "texto") ou como texto puro numa linha
    const json = parse(response.text);
    const plain = json === null && /^[A-Za-z0-9._~+/=-]{16,4096}$/.test(response.text.trim()) ? response.text.trim() : null;
    const candidate = plain ?? (typeof json === 'string' ? json : (json?.token ?? json?.data?.token ?? json?.data ?? json?.access_token));
    const ok = response.status >= 200 && response.status < 300;
    if (!ok || typeof candidate !== 'string' || candidate.trim() === '') {
      throw new SourceUnavailableError(
        ok
          ? 'Vértice: o pedido de acesso não devolveu o token esperado.'
          : `Vértice: o acesso foi recusado (HTTP ${response.status}). Confira o usuário e a senha de leitura.`,
      );
    }

    token = candidate.trim();
  }

  async function read(path) {
    if (!withKey && !token) await login();
    let response;
    try {
      response = await send(optionsFor(path, 'GET', withKey ? { 'x-api-key': apiKey } : { authorization: `Bearer ${token}` }), null);
    } catch (error) {
      throw new SourceUnavailableError(`Vértice: não respondeu à leitura dos centros de custo (${describe(error)}).`);
    }

    if (response.status === 401 || response.status === 403) {
      if (withKey) throw new SourceUnavailableError(`Vértice: a chave foi recusada (HTTP ${response.status}). Confira PF_VERTICE_CHAVE.`);
      throw new Refused();
    }

    if (response.status !== 200) throw new SourceUnavailableError(`Vértice: a leitura respondeu HTTP ${response.status}.`);
    const json = parse(response.text);
    if (json === null || typeof json !== 'object') throw new SourceUnavailableError('Vértice: a resposta não é JSON.');
    if (Number(json.code) !== 200) {
      throw new SourceUnavailableError(
        `Vértice: a leitura voltou com code ${json.code ?? 'ausente'} (${String(json.message ?? 'sem mensagem').slice(0, 200)}).`,
      );
    }

    if (!Array.isArray(json.data)) throw new SourceUnavailableError('Vértice: a resposta não trouxe a lista ("data").');
    if (json.data.length > MAX_ITEMS) throw new SourceUnavailableError(`Vértice: a lista passou de ${MAX_ITEMS} itens.`);
    return json.data;
  }

  return Object.freeze({
    kind: 'vertice',

    /** Porta da origem: sem paginação na API — tudo vem na primeira página. */
    async list({ since = null, page = 1 }) {
      if (page > 1) return { items: [], total: 0 };
      // exatamente como no exemplo da Alessandra (22/10): ?alteradoDesde=2026-10-20T14:00:00 — os ":" vão sem codificar
      // (permitidos na consulta, RFC 3986); o valor só tem dígitos, "-", "T" e ":"
      const query = since === null ? '' : `?alteradoDesde=${instantToLocal(since)}`;
      const path = `${new URL('api/cost-centers/leitura', withSlash(base)).pathname}${query}`;
      let data;
      try {
        data = await read(path);
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
        token = null; // recusado: um novo login e uma nova tentativa
        try {
          data = await read(path);
        } catch (again) {
          if (again instanceof Refused) throw new SourceUnavailableError('Vértice: a leitura foi recusada mesmo com um acesso novo.');
          throw again;
        }
      }

      return { items: data.map(toContractItem), total: data.length };
    },
  });
}

const withSlash = (url) => new URL(url.href.endsWith('/') ? url.href : `${url.href}/`);
/** Motivo curto de uma falha de rede, sem dados (nunca o token nem a senha). */
const describe = (error) => String(error?.code ?? error?.message ?? 'erro de rede').slice(0, 80);
