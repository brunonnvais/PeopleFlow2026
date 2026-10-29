// 1.1-G2 — Leitura do corpo cru de um envio grande (os .zip do eSocial, até 250 MB) direto num espaço do tamanho declarado
// (Content-Length), sem a cópia dupla do express.raw. Conexão que já caiu, cai no meio, fica parada ou manda mais/menos que o
// declarado: recusa, e nada é lido nem gravado. Revisão da 1.1-G2: a conexão pode cair ANTES desta leitura começar (enquanto a
// rota confere permissão e registro LGPD) — os eventos já passaram e a espera nunca terminaria, prendendo o "um envio por vez".
import { ValidationError } from '../core/shared/errors.js';

export const ABORTED_MESSAGE = 'A conexão caiu durante o envio. Nada foi gravado. Envie de novo.';
/** [DECISÃO TÉCNICA DE SEGURANÇA] sem receber nada por 2 min, o envio é dado como interrompido (libera o "um envio por vez"). */
export const BODY_IDLE_MS = 2 * 60 * 1000;

/** A conexão já caiu (antes ou durante a leitura)? */
export const connectionLost = (request) =>
  request.destroyed === true || request.readableAborted === true || (request.complete !== true && request.socket?.destroyed === true);

/**
 * @param {import('node:http').IncomingMessage} request
 * @param {number} length bytes declarados (já conferidos contra os limites)
 * @param {{ idleMs?: number }} [options]
 * @returns {Promise<Buffer>}
 */
export function readRequestBody(request, length, { idleMs = BODY_IDLE_MS } = {}) {
  const aborted = () => new ValidationError('upload-aborted', ABORTED_MESSAGE, { field: 'arquivo' });
  if (connectionLost(request)) return Promise.reject(aborted());
  return new Promise((resolve, reject) => {
    const body = Buffer.allocUnsafe(length);
    let offset = 0;
    let done = false;
    const finish = () => {
      done = true;
      request.setTimeout?.(0);
    };
    const fail = (error) => {
      if (done) return;
      finish();
      request.resume(); // descarta o resto, sem guardar
      reject(error);
    };
    // parado (sem nenhum byte) por idleMs: interrompido; a conexão é fechada
    request.setTimeout?.(idleMs, () => {
      fail(aborted());
      request.destroy();
    });
    request.on('data', (chunk) => {
      if (done) return;
      if (offset + chunk.length > length) {
        fail(new ValidationError('invalid-body', 'Requisição inválida.', { field: 'arquivo' }));
        return;
      }

      chunk.copy(body, offset);
      offset += chunk.length;
    });
    request.on('end', () => {
      if (done) return;
      if (offset !== length) {
        fail(aborted());
        return;
      }

      finish();
      resolve(body);
    });
    request.on('error', () => fail(aborted()));
    request.on('close', () => {
      if (request.complete !== true) fail(aborted());
    });
  });
}
