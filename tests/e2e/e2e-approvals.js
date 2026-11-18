// b1 — Aprovação nos testes E2E: a gravação vira pedido e OUTRA pessoa aprova (D51). Abre uma segunda sessão do
// navegador (contexto próprio, com o cookie dela) e decide pela API de dentro da página — o cookie __Host- é Secure e só
// o navegador o envia em http://127.0.0.1. Usuários FICTÍCIOS do setup global (senha aleatória da execução).
import { expect } from '@playwright/test';

// Pedidos do teste atual (fix/e2e-aprovacoes-isoladas, 18/11): cada teste aprova só o que ele mesmo criou. No E2E
// completo, outras specs deixam pedidos esperando as mesmas pessoas; aprovar "todos os pendentes" (até 25 por página)
// passava do tempo do teste, nem chegava ao pedido certo ou decidia pedidos de outra spec.
let reads = [];

function listen(context) {
  context.on('response', (response) => {
    // 202 = a gravação virou pedido (approval-responses.js). Só esse corpo é lido: o de outras respostas (ex.: o POST do
    // login, que navega) pode nunca ficar disponível; e a leitura tem limite para nunca prender o teste.
    if (response.status() !== 202 || !(response.headers()['content-type'] ?? '').includes('json')) return;
    reads.push(
      Promise.race([
        response.json().then(
          (body) => (typeof body?.aprovacao === 'string' ? body.aprovacao : null),
          () => null,
        ),
        new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
      ]),
    );
  });
}

/**
 * Começa a contar os pedidos de um teste (chamar no beforeEach com page.context()). As sessões de openSession já
 * entram no rastreio; qualquer gravação delas ou da página do teste que vire pedido (resposta 202 com "aprovacao") conta.
 */
export function trackRequests(context) {
  reads = [];
  listen(context);
}

/** Números dos pedidos que o teste atual criou até agora. */
export async function ownRequestIds() {
  return [...new Set((await Promise.all(reads)).filter(Boolean))];
}

/**
 * Sessão de outra pessoa (ex.: 'e2e.rh'), num contexto separado do navegador. O contexto criado à mão não herda o
 * baseURL do projeto: quem chama passa testInfo.project.use.baseURL.
 */
export async function openSession(browser, login, baseURL) {
  const context = await browser.newContext({ baseURL });
  listen(context);
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);

  /** Decide (aprovar|reprovar) um pedido pela API; devolve o detalhe do pedido. */
  async function decide(requestId, decisao = 'aprovar', motivo) {
    const { status, body } = await page.evaluate(
      async ({ id, decision, reason }) => {
        const view = await (await fetch(`/api/aprovacoes/${id}`)).json();
        const response = await fetch(`/api/aprovacoes/${id}/decisao`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ decisao: decision, ...(reason === undefined ? {} : { motivo: reason }), versao: view.versao }),
        });
        return { status: response.status, body: await response.json() };
      },
      { id: requestId, decision: decisao, reason: motivo },
    );
    expect(status, JSON.stringify(body)).toBe(200);
    return body;
  }

  /** Pedidos pendentes que esta pessoa pode decidir (para achar o pedido gerado pela tela). */
  async function pendingIds() {
    return page.evaluate(async () => (await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json()).itens.map((item) => item.id));
  }

  /** Esta pessoa pode decidir a etapa atual do pedido? */
  async function canDecide(requestId) {
    return page.evaluate(async (id) => {
      const response = await fetch(`/api/aprovacoes/${id}`);
      return response.ok && (await response.json()).podeDecidir === true;
    }, requestId);
  }

  /** Aprova os pedidos do teste atual que estão esperando esta pessoa (nunca os de outro teste). */
  async function approveOwn() {
    for (const id of await ownRequestIds()) if (await canDecide(id)) await decide(id);
  }

  return { page, decide, pendingIds, approveOwn, close: () => context.close() };
}

/**
 * Grava pela API de DENTRO da página (como a tela) e devolve o número do pedido (a resposta tem de ser 202).
 * @param {import('@playwright/test').Page} page
 */
export async function submitViaApi(page, method, path, body) {
  const { status, json } = await page.evaluate(
    async ({ verb, url, payload }) => {
      const response = await fetch(url, { method: verb, headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      return { status: response.status, json: await response.json() };
    },
    { verb: method, url: path, payload: body },
  );
  expect(status, JSON.stringify(json)).toBe(202);
  return json.aprovacao;
}
