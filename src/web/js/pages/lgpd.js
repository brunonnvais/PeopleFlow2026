// b7 — Tela "LGPD" (D56; C9; Seção 11): registro (encarregado, IA da carga, base legal e retenção de cada tratamento) e a
// trilha de quem viu dado restrito. Sem regra aqui: permissões, validação, a fila (dupla checagem) e a confirmação do
// encarregado ficam no servidor. A base legal é escolhida pelo encarregado: nada vem marcado (P-106).
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson } from '../api.js';

const SENT = 'Enviado para confirmação do encarregado (dupla checagem). O registro só muda depois de aprovado.';
const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const formatDay = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/** QA do b7: enquanto houver pedido pendente, a linha mostra quem pediu e quando, e não aceita outro envio. */
const pendingNote = (pending) =>
  el('p', { class: 'pf-d10', role: 'note' }, [
    `Aguardando confirmação (pedido de ${formatDay(pending.pedidoEm)} por ${pending.pedidoPor ?? '—'}). `,
    el('a', { href: `/aprovacoes/${encodeURIComponent(pending.aprovacao)}`, 'data-link': '' }, ['Ver o pedido']),
  ]);

/** @param {{ navigate: Function, takeFlash: () => string|null }} context */
export function lgpdPage({ navigate, takeFlash }) {
  const title = el('h1', {}, ['LGPD']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o registro LGPD…')]);
  const reload = (notice) => navigate('/lgpd', { notice });

  /** Resposta de um envio: 202 (pedido), 200 (nada mudou) ou erro com o campo. */
  async function send(path, payload, region) {
    const { status: code, body: result } = await requestJson('PUT', path, payload);
    if (code === 202) return reload(SENT);
    if (code === 200) return reload('Nenhuma alteração para enviar.');
    const link =
      code === 409 && result?.aprovacao
        ? [el('a', { href: `/aprovacoes/${encodeURIComponent(result.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
        : [];
    region.error(result?.error ?? 'Não foi possível enviar agora.', link);
    return undefined;
  }

  function treatmentCard(item, bases, canEdit) {
    const region = createStatusRegion();
    const chosen = new Set(item.basesLegais);
    const labelOf = (code) => bases.find((base) => base.codigo === code)?.rotulo ?? code;
    const details = el('dl', { class: 'pf-details' }, []);
    for (const [label, value] of [
      ['Dados', item.dados],
      ['Finalidade', item.finalidade],
      ['Base legal', item.basesLegais.length > 0 ? item.basesLegais.map(labelOf).join('; ') : 'Não registrada'],
      ['Retenção', item.retencao ?? '—'],
      ['Situação', item.confirmadoEm ? `Confirmada por ${item.confirmadoPor} em ${formatDateTime(item.confirmadoEm)}` : 'Não confirmada'],
      ['Origem', item.origem],
    ]) {
      details.append(el('dt', {}, [label]), el('dd', {}, [value]));
    }

    const children = [el('h3', {}, [item.nome]), details];
    if (item.pendente) {
      children.push(pendingNote(item.pendente));
    } else if (canEdit) {
      const fieldset = el('fieldset', { class: 'pf-picker-results', id: `pf-lgpd-${item.chave}-bases` }, [
        el('legend', {}, ['Base legal (art. 7º) — escolhida pelo encarregado']),
        ...bases.map((base) => {
          const id = `pf-lgpd-${item.chave}-${base.codigo}`;
          const box = el('input', { type: 'checkbox', id, value: base.codigo });
          box.checked = chosen.has(base.codigo);
          return el('div', { class: 'pf-picker-option' }, [box, el('label', { for: id }, [base.rotulo])]);
        }),
      ]);
      const retentionId = `pf-lgpd-${item.chave}-retencao`;
      const retention = el('input', { id: retentionId, type: 'text', maxlength: '300', value: item.retencao ?? '' });
      const save = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Enviar para confirmação']);
      save.addEventListener('click', async () => {
        region.clear();
        save.disabled = true;
        const basesLegais = [...fieldset.querySelectorAll('input:checked')].map((box) => box.value);
        await send(
          `/api/lgpd/tratamentos/${encodeURIComponent(item.chave)}`,
          { basesLegais, retencao: retention.value, versao: item.versao },
          region,
        );
        save.disabled = false;
      });
      children.push(
        el('details', { class: 'pf-lgpd-edit' }, [
          el('summary', {}, ['Registrar base legal e retenção']),
          fieldset,
          el('div', { class: 'pf-field' }, [el('label', { for: retentionId }, ['Retenção (texto livre, opcional)']), retention]),
          region.node,
          save,
        ]),
      );
    }

    return el('article', { class: 'pf-lgpd-treatment', id: `pf-lgpd-${item.chave}` }, children);
  }

  function retentionSection(data) {
    const region = createStatusRegion();
    const info = el('p', { role: 'note', class: data.retencao.provisoria ? 'pf-d10' : 'pf-muted' }, [
      `As linhas lidas dos relatórios da checagem eSocial são apagadas depois de ${data.retencao.dias} dias (ficam só os totais e quem gerou). `,
      data.retencao.provisoria
        ? 'Valor provisório (P-133), a confirmar pelo encarregado.'
        : `Confirmada por ${data.retencao.confirmadaPor} em ${formatDateTime(data.retencao.confirmadaEm)}.`,
    ]);
    // T-10 (Tadeu, 19/10): as cargas de colaboradores não têm prazo.
    const loads = el('p', { role: 'note', class: 'pf-note' }, [
      el('strong', {}, ['Cargas de colaboradores: ']),
      'as linhas das prévias aprovadas e rejeitadas ficam guardadas sem prazo (decisão do encarregado, Antonio Tadeu, em 19/10/2026). O arquivo convertido não é guardado: só o nome e a impressão digital.',
    ]);
    const children = [el('h2', { id: 'pf-lgpd-retencao-titulo' }, ['Retenção']), loads, info];
    if (data.retencao.pendente) {
      children.push(pendingNote(data.retencao.pendente));
    } else if (data.podeEditar) {
      const days = el('input', {
        id: 'pf-lgpd-retencao-dias',
        type: 'number',
        min: '1',
        max: '3650',
        step: '1',
        value: String(data.retencao.dias),
      });
      const save = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Enviar para confirmação']);
      save.addEventListener('click', async () => {
        region.clear();
        save.disabled = true;
        await send('/api/lgpd/retencao', { dias: Number(days.value), versao: data.retencao.versao }, region);
        save.disabled = false;
      });
      children.push(
        el('div', { class: 'pf-field' }, [el('label', { for: days.id }, ['Retenção dos relatórios da checagem eSocial (dias)']), days]),
        region.node,
        save,
      );
    }

    return el('section', { class: 'pf-block', 'aria-labelledby': 'pf-lgpd-retencao-titulo' }, children);
  }

  async function load() {
    const { status: code, body: data } = await requestJson('GET', '/api/lgpd');
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar o registro LGPD.'));
      return;
    }

    const summary = el('dl', { class: 'pf-details' });
    for (const [label, value] of [
      ['Encarregado (D56)', data.encarregado],
      ['IA na carga inicial (C9)', `${data.ia.ferramenta}; uso aprovado por ${data.ia.responsavel}`],
    ]) {
      summary.append(el('dt', {}, [label]), el('dd', {}, [value]));
    }

    // 1.1-F2 (AA-15): completo = os tratamentos gerais; a carga por IA, à parte (exige também o tratamento dela)
    const readiness = data.prontoParaDadosReais
      ? el('div', { class: 'pf-login-info', role: 'status' }, [
          el('p', {}, ['Registro completo: a importação aceita as origens com dados reais (só no ambiente de homologação, b10).']),
          el('p', {}, [
            data.cargaIaLiberada
              ? 'Carga por IA (relatório do Alterdata convertido por IA): liberada.'
              : `Carga por IA (relatório do Alterdata convertido por IA): ainda não — falta ${data.faltaCargaIa.join('; ')}.`,
          ]),
        ])
      : el('div', { class: 'pf-login-alert', role: 'note' }, [
          el('p', {}, ['Registro incompleto: dados reais ainda não podem entrar. Falta:']),
          el(
            'ul',
            {},
            data.falta.map((item) => el('li', {}, [item])),
          ),
        ]);

    body.replaceChildren(
      summary,
      readiness,
      el('section', { class: 'pf-block', 'aria-labelledby': 'pf-lgpd-tratamentos-titulo' }, [
        el('h2', { id: 'pf-lgpd-tratamentos-titulo' }, ['Tratamentos e base legal']),
        el('p', { class: 'pf-muted' }, [
          'O TI registra o que o encarregado decidiu; a alteração vai para a dupla checagem e fica confirmada quando o encarregado aprova.',
        ]),
        ...data.tratamentos.map((item) => treatmentCard(item, data.basesLegais, data.podeEditar)),
      ]),
      retentionSection(data),
      el('section', { class: 'pf-block', 'aria-labelledby': 'pf-lgpd-acessos-titulo' }, [
        el('h2', { id: 'pf-lgpd-acessos-titulo' }, ['Acessos a dados restritos']),
        el('p', { class: 'pf-muted' }, [
          'Quem viu o CPF sem máscara ou um salário, quando, em que tela e de quantos registros. O valor visto nunca é registrado.',
        ]),
        createGrid({
          endpoint: '/api/lgpd/acessos',
          exportEndpoint: '/api/lgpd/acessos.csv',
          label: 'acessos',
          singular: 'acesso',
          emptyText: 'Nenhum acesso a dado restrito registrado.',
        }),
      ]),
    );
  }

  load();
  return [title, status.node, body];
}
