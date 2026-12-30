// ADAPTADOR NSI-364 (Bruno, 28/12) — envio pela API do Microsoft 365 (Graph, sendMail), alternativa ao SMTP (smtp-transport.js).
// Mesma porta "transporte" do núcleo: a caixa de saída, a trava (pendente → enviando), as 5 tentativas, a trilha e a tela
// "E-mails enviados" são as mesmas; só o caminho até a Microsoft muda.
// - Autenticação de APLICATIVO (client credentials): tenant, client id e segredo vêm só do .env (config.js). Nenhuma conta de
//   pessoa, nenhuma senha de caixa, nada a tirar do MFA. A permissão Mail.Send de aplicativo fica restrita a UMA caixa pela
//   política de acesso do Exchange (Application Access Policy) — passo a passo no roteiro de subida.
// - Token guardado só em memória até 1 minuto antes de vencer; 401 descarta o token (a próxima tentativa pede outro).
// - Erro vira só código (status HTTP e o código do Graph/Entra, ex.: ErrorAccessDenied, invalid_client): nunca o segredo, o token,
//   o corpo da resposta nem o texto do e-mail. [DECISÃO TÉCNICA DE SEGURANÇA]
import { isSafeRecipient } from '../../core/email/mailbox.js';

export const GRAPH_AUTHORITY_URL = 'https://login.microsoftonline.com';
export const GRAPH_API_URL = 'https://graph.microsoft.com';
const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';
const SAFE_DETAIL = /^[A-Za-z0-9_.]{1,60}$/;

/** Erro com só o código: failureReason (email-delivery.js) grava "code responseCode" — ex.: "GRAPH 403 ErrorAccessDenied". */
function graphError(code, status, detail) {
  const safe = typeof detail === 'string' && SAFE_DETAIL.test(detail) ? ` ${detail}` : '';
  return Object.assign(new Error('falha no Microsoft Graph'), { code, responseCode: `${status}${safe}` });
}

/** Falha de rede (sem resposta): o código do sistema (ECONNREFUSED, ENOTFOUND…) ou ETIMEDOUT; nunca a mensagem (pode ter URL). */
function networkError(error) {
  const code = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'ETIMEDOUT' : (error?.cause?.code ?? 'ENETWORK');
  return Object.assign(new Error('falha de rede'), { code: String(code).slice(0, 40) });
}

/**
 * @param {{ tenantId: string, clientId: string, clientSecret: string, mailbox: string,
 *           authorityUrl?: string, graphUrl?: string, fetchImpl?: typeof fetch, now?: () => number, timeoutMs?: number }} graph
 *   authorityUrl e graphUrl só mudam nos testes (servidor falso); em produção, os da Microsoft.
 * @returns {{ send(message: { from: string, to: string, subject: string, text: string }): Promise<void>, close(): void }}
 */
export function createGraphTransport({
  tenantId,
  clientId,
  clientSecret,
  mailbox,
  authorityUrl = GRAPH_AUTHORITY_URL,
  graphUrl = GRAPH_API_URL,
  fetchImpl = fetch,
  now = () => Date.now(),
  timeoutMs = 20_000,
}) {
  let token = null;
  let expiresAt = 0;

  async function call(url, init) {
    try {
      return await fetchImpl(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      throw networkError(error);
    }
  }

  async function accessToken() {
    if (token && now() < expiresAt - 60_000) return token;
    const response = await call(`${authorityUrl}/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret, scope: GRAPH_SCOPE }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.access_token !== 'string') throw graphError('GRAPH_TOKEN', response.status, data.error);
    token = data.access_token;
    expiresAt = now() + (Number(data.expires_in) > 0 ? Number(data.expires_in) : 3600) * 1000;
    return token;
  }

  return Object.freeze({
    async send({ to, subject, text }) {
      // E-SEC-1: a mesma regra do destinatário do SMTP (um texto só vira um destinatário — ele mesmo)
      if (!isSafeRecipient(to)) throw Object.assign(new Error('destinatário recusado'), { code: 'EDESTINATARIO' });
      const bearer = await accessToken();
      const response = await call(`${graphUrl}/v1.0/users/${encodeURIComponent(mailbox)}/sendMail`, {
        method: 'POST',
        headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          message: {
            subject,
            body: { contentType: 'Text', content: text },
            toRecipients: [{ emailAddress: { address: to } }],
            // e-mail automático: o Exchange não manda "fora do escritório" de volta (o Graph só aceita cabeçalhos "X-")
            internetMessageHeaders: [{ name: 'X-Auto-Response-Suppress', value: 'All' }],
          },
          saveToSentItems: false,
        }),
      });
      if (response.status === 202) return;
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) token = null; // token recusado: a próxima tentativa pede outro
      throw graphError('GRAPH', response.status, data?.error?.code);
    },
    close() {},
  });
}
