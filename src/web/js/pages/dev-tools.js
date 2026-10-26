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

  // 1.1-A: simulador da origem dos centros de custo (dados fictícios). Só aparece quando a origem é o simulador.
  const simulator = el('section', { class: 'pf-block', 'aria-labelledby': 'pf-simulador-titulo', hidden: '' });
  const simulatorInfo = el('p', { role: 'status' }, ['']);
  const describe = (data, code) => {
    const done = code ? ` Último código afetado: ${code}.` : '';
    simulatorInfo.textContent = `Simulador: ${data.ativos} ativos, ${data.inativos} inativos, ${data.recusados} fora do contrato; origem ${data.foraDoAr ? 'FORA DO AR' : 'no ar'}.${done} A cópia só muda na próxima sincronização.`;
  };
  const simulatorButton = (label, acao) => {
    const button = el('button', { type: 'button', class: 'pf-button' }, [label]);
    button.addEventListener('click', async () => {
      status.clear();
      const { status: code, body } = await requestJson('POST', '/api/dev/simulador-centros-de-custo', { acao });
      if (code === 200) describe(body, body.codigo);
      else status.error(body?.error ?? 'Não foi possível usar o simulador.');
    });
    return button;
  };
  simulator.append(
    el('h2', { id: 'pf-simulador-titulo' }, ['Simulador dos centros de custo (Vértice)']),
    el('p', { class: 'pf-muted' }, [
      'Muda a origem fictícia dos centros de custo. Depois, use "Sincronizar agora" em Centros de custo › Registro das sincronizações (ou espere a sincronização de hora em hora).',
    ]),
    el('div', { class: 'pf-form-actions' }, [
      simulatorButton('Incluir um centro de custo', 'incluir'),
      simulatorButton('Renomear um', 'renomear'),
      simulatorButton('Inativar um', 'inativar'),
      simulatorButton('Incluir um item fora do contrato', 'recusado'),
      simulatorButton('Origem fora do ar', 'fora-do-ar'),
      simulatorButton('Origem de volta', 'no-ar'),
    ]),
    simulatorInfo,
  );
  requestJson('GET', '/api/dev/simulador-centros-de-custo').then(({ status: code, body }) => {
    if (code !== 200) return;
    simulator.hidden = false;
    describe(body);
  });

  // 1.1-C4 parte 4: escalonar agora, como se o prazo das etapas atuais tivesse vencido (sem esperar os dias úteis)
  const escalateInfo = el('p', { class: 'pf-muted', 'aria-live': 'polite' });
  const escalate = el('button', { type: 'button', class: 'pf-button' }, ['Escalonar agora (prazo vencido)']);
  escalate.addEventListener('click', async () => {
    status.clear();
    escalate.disabled = true;
    const { status: code, body } = await requestJson('POST', '/api/dev/escalonar', {});
    escalate.disabled = false;
    if (code === 200) escalateInfo.textContent = `Etapas escalonadas: ${body.escalonados}.`;
    else status.error(body?.error ?? 'Não foi possível escalonar.');
  });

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
    simulator, // 1.1-A: antes da caixa de saída (que cresce), para o QA achar
    el('section', { class: 'pf-block', 'aria-labelledby': 'pf-escalonar-titulo' }, [
      el('h2', { id: 'pf-escalonar-titulo' }, ['Escalonamento da Central']),
      el('p', { class: 'pf-muted' }, [
        'Sobe um nível a etapa atual de TODOS os pedidos pendentes, como se o prazo tivesse vencido (a rodada real roda a cada 15 minutos e só pega os vencidos). Gestor → o gestor acima; RH ou DP → Diretoria; Diretoria não sobe.',
      ]),
      escalate,
      escalateInfo,
    ]),
    el('section', { class: 'pf-block', 'aria-labelledby': 'pf-caixa-titulo' }, [
      el('h2', { id: 'pf-caixa-titulo' }, ['Caixa de saída de e-mails']),
      refresh,
      list,
    ]),
  ];
}
