// Handler HTTP da fundação (node:http, sem framework). Nenhuma regra de negócio nem API de módulo ainda.
// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] até o padrão de API da casa (docs/padrao-imobgest-pendente.md).
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { serveStatic } from './static-files.js';

const PUBLIC_ROOT = fileURLToPath(new URL('../../web/', import.meta.url));

/** Cabeçalhos de segurança aplicados a toda resposta. */
export const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
});

/**
 * @param {{ logger: ReturnType<typeof import('../logger.js').createLogger>, publicRoot?: string }} deps
 */
export function createApp({ logger, publicRoot = PUBLIC_ROOT }) {
  return async function handle(request, response) {
    const started = process.hrtime.bigint();
    const correlationId = randomUUID();
    // Só o caminho: a query string pode carregar dado pessoal e nunca vai para o log.
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;

    const send = (status, body, contentType) => {
      response.writeHead(status, {
        ...SECURITY_HEADERS,
        'Content-Type': contentType,
        'X-Correlation-Id': correlationId,
        'Cache-Control': 'no-store',
      });
      response.end(body);
    };

    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        send(405, JSON.stringify({ error: 'Método não permitido.' }), 'application/json; charset=utf-8');
      } else if (path === '/health/live') {
        send(200, JSON.stringify({ status: 'ok' }), 'application/json; charset=utf-8');
      } else if (path.startsWith('/api/')) {
        // Nenhuma API de módulo existe na M0-A1 (F35–F41 não implementados).
        send(404, JSON.stringify({ error: 'Recurso não encontrado.' }), 'application/json; charset=utf-8');
      } else {
        const file = await serveStatic(publicRoot, path);
        if (file.status === 200) {
          send(200, request.method === 'HEAD' ? undefined : file.body, file.contentType);
        } else {
          send(file.status, file.status === 400 ? 'Requisição inválida.' : 'Não encontrado.', 'text/plain; charset=utf-8');
        }
      }
    } catch (error) {
      // Mensagem genérica ao usuário; detalhe (mascarado) só no log, com o id de correlação.
      logger.error('Erro não tratado na requisição.', { correlationId, path, error });
      if (!response.headersSent) {
        send(500, JSON.stringify({ error: 'Erro inesperado.', correlationId }), 'application/json; charset=utf-8');
      }
    } finally {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      logger.info('http', { method: request.method, path, status: response.statusCode, ms: Math.round(ms), correlationId });
    }
  };
}
