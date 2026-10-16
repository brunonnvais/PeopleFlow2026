// b5 — Ferramentas de teste (SÓ desenvolvimento e teste; ADMIN): a caixa de saída de e-mails (D53: o serviço do TI entra
// depois) e a data simulada das regras de senha (90 dias, validade da provisória e do link). Nos demais ambientes a API
// não existe (404) e o item de menu some.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson } from '../api.js';

/** Texto do e-mail com links clicáveis (a caixa de saída imita a caixa de entrada da pessoa). */
function mailBody(text) {
  const nodes = [];
  for (const part of text.split(/(https?:\/\/\S+)/)) {
    nodes.push(/^https?:\/\//.test(part) ? el('a', { href: part, rel: 'noopener' }, [part]) : part);
  }

  return el('pre', { class: 'pf-mail-body' }, nodes);
}

/** @param {{ user: object }} context */
export function devToolsPage({ user }) {
  const title = el('h1', {}, ['Ferramentas de teste']);
  if (!(user?.permissions ?? []).includes('dev-tools:view')) {
    return [title, stateView('denied', 'Só o administrador, e só em desenvolvimento e teste.')];
  }

  const status = createStatusRegion();
  const clockInfo = el('p', { role: 'status' }, ['Carregando…']);
  const days = el('input', { id: 'pf-relogio-dias', type: 'number', min: '0', max: '400', step: '1', value: '0' });
  const apply = el('button', { type: 'button', class: 'pf-button' }, ['Aplicar']);
  let edited = false; // a leitura inicial chega depois: não apaga o que a pessoa digitou nem desfaz um "Aplicar" já enviado
  days.addEventListener('input', () => {
    edited = true;
  });
  const showClock = (data, { initial = false } = {}) => {
    if (initial && edited) return;
    days.value = String(data.dias);
    clockInfo.textContent =
      data.dias === 0
        ? 'Data real (nenhum avanço).'
        : `Regras de senha usando a data simulada: ${new Date(data.dataSimulada).toLocaleString('pt-BR')} (${data.dias} dias à frente).`;
  };
  requestJson('GET', '/api/dev/relogio').then(({ status: code, body }) => code === 200 && showClock(body, { initial: true }));
  apply.addEventListener('click', async () => {
    status.clear();
    edited = true;
    const { status: code, body } = await requestJson('PUT', '/api/dev/relogio', { dias: Number(days.value) });
    if (code === 200) showClock(body);
    else status.error(body?.error ?? 'Não foi possível mudar a data simulada.');
  });

  const list = el('div', { class: 'pf-mail-list' }, [stateView('loading', 'Carregando a caixa de saída…')]);
  const refresh = el('button', { type: 'button', class: 'pf-button' }, ['Atualizar']);
  async function loadOutbox() {
    const { status: code, body } = await requestJson('GET', '/api/dev/caixa-de-saida');
    if (code !== 200) {
      list.replaceChildren(stateView('error', body?.error ?? 'Não foi possível carregar a caixa de saída.'));
      return;
    }

    list.replaceChildren(
      ...(body.itens.length === 0
        ? [stateView('empty', 'Nenhum e-mail enviado ainda.')]
        : body.itens.map((mail) =>
            el('article', { class: 'pf-mail' }, [
              el('h3', {}, [mail.assunto]),
              el('p', { class: 'pf-muted' }, [`Para ${mail.para} · ${new Date(mail.quando).toLocaleString('pt-BR')}`]),
              mailBody(mail.texto),
            ]),
          )),
    );
  }

  refresh.addEventListener('click', loadOutbox);
  loadOutbox();

  return [
    title,
    el('p', { class: 'pf-d10', role: 'note' }, [
      'Só em desenvolvimento e teste. Nenhum e-mail sai daqui: o envio real depende do serviço de e-mail do TI (D53).',
    ]),
    status.node,
    el('section', { class: 'pf-block', 'aria-labelledby': 'pf-relogio-titulo' }, [
      el('h2', { id: 'pf-relogio-titulo' }, ['Data simulada das regras de senha']),
      el('p', { class: 'pf-muted' }, [
        'Avança o relógio usado para os 90 dias da senha, a validade da senha provisória (24 h) e do link (30 min). Não muda a trilha de auditoria. Avançar 91 dias vence também a sua senha.',
      ]),
      el('div', { class: 'pf-field' }, [el('label', { for: days.id }, ['Dias à frente (0 = data real)']), days]),
      apply,
      clockInfo,
    ]),
    el('section', { class: 'pf-block', 'aria-labelledby': 'pf-caixa-titulo' }, [
      el('h2', { id: 'pf-caixa-titulo' }, ['Caixa de saída de e-mails']),
      refresh,
      list,
    ]),
  ];
}
