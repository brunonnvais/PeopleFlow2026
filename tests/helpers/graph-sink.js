// NSI-364 — servidor FALSO do Microsoft Graph para os testes, em 127.0.0.1 e porta livre: responde ao pedido de token
// (client credentials) e ao sendMail como a Microsoft (202 sem corpo), guarda as mensagens para o teste conferir e simula falhas.
// Nada sai da máquina. Aceita um único aplicativo (tenant, client id e segredo FICTÍCIOS passados pelo teste) e uma única caixa.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

/**
 * @param {{ tenantId: string, clientId: string, clientSecret: string, mailbox: string, expiresIn?: number }} app
 * @returns {Promise<{ url: string, messages: object[], tokenRequests: number, fail(next: { status: number, code?: string, times?: number }): void,
 *                     expireTokens(): void, close(): Promise<void> }>}
 */
export async function startGraphSink({ tenantId, clientId, clientSecret, mailbox, expiresIn = 3600 }) {
  const messages = [];
  const tokens = new Set();
  const failures = [];
  const state = { tokenRequests: 0 };
  const read = (request) =>
    new Promise((resolve) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => resolve(body));
    });
  const json = (response, status, body) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(body === undefined ? '' : JSON.stringify(body));
  };

  const server = createServer(async (request, response) => {
    const body = await read(request);
    if (request.method === 'POST' && request.url === `/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`) {
      state.tokenRequests += 1;
      const form = new URLSearchParams(body);
      const valid =
        form.get('grant_type') === 'client_credentials' &&
        form.get('client_id') === clientId &&
        form.get('client_secret') === clientSecret &&
        form.get('scope') === 'https://graph.microsoft.com/.default';
      if (!valid) return json(response, 401, { error: 'invalid_client' });
      const token = randomBytes(16).toString('hex');
      tokens.add(token);
      return json(response, 200, { token_type: 'Bearer', expires_in: expiresIn, access_token: token });
    }

    if (request.method === 'POST' && request.url === `/v1.0/users/${encodeURIComponent(mailbox)}/sendMail`) {
      const bearer = /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
      if (!bearer || !tokens.has(bearer)) return json(response, 401, { error: { code: 'InvalidAuthenticationToken' } });
      const failure = failures[0];
      if (failure) {
        failure.times -= 1;
        if (failure.times <= 0) failures.shift();
        return json(response, failure.status, failure.code ? { error: { code: failure.code } } : undefined);
      }

      messages.push(JSON.parse(body));
      response.writeHead(202);
      return response.end();
    }

    // outra caixa ou outra rota: como a política de acesso do Exchange recusaria
    return json(response, 403, { error: { code: 'ErrorAccessDenied' } });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    messages,
    get tokenRequests() {
      return state.tokenRequests;
    },
    fail({ status, code, times = 1 }) {
      failures.push({ status, code, times });
    },
    expireTokens() {
      tokens.clear();
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}
