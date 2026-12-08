// 1.1-C4.1 (F36) — "Parâmetros": os parâmetros do catálogo (o prazo da Central, X-3, e o corte do organograma), o valor em
// vigor e o pedido pendente. O RH pede outro valor; vira pedido e outro RH aprova (P-94). Sem regra aqui: limites e permissão
// são do servidor.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson } from '../api.js';

const SENT = 'Enviado para aprovação (RH). O valor só muda depois de aprovado.';

/** @param {{ navigate: Function, takeFlash: () => string|null }} context */
export function parametersPage({ navigate, takeFlash }) {
  const title = el('h1', {}, ['Parâmetros']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando os parâmetros…')]);

  function form(item) {
    const id = `pf-parametro-${item.chave.replace(/[^a-z0-9]/g, '-')}`;
    const region = createStatusRegion();
    const input = el('input', {
      id,
      type: 'number',
      inputmode: 'numeric',
      step: '1',
      ...(item.minimo !== null ? { min: String(item.minimo) } : {}),
      ...(item.maximo !== null ? { max: String(item.maximo) } : {}),
      'aria-describedby': `${id}-erro`,
    });
    const error = el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' });
    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const node = el('form', { class: 'pf-form', novalidate: '' }, [
      region.node,
      el('div', { class: 'pf-field' }, [el('label', { for: id }, [`Novo valor (de ${item.minimo} a ${item.maximo})`]), input, error]),
      el('div', { class: 'pf-form-actions' }, [save]),
    ]);
    input.addEventListener('input', () => {
      error.hidden = true;
      input.removeAttribute('aria-invalid');
    });
    node.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      region.clear();
      save.disabled = true;
      const { status: code, body: result } = await requestJson('PUT', `/api/parametros/${encodeURIComponent(item.chave)}`, {
        valor: input.value,
        versao: item.versao,
      });
      save.disabled = false;
      if (code === 202) return navigate('/parametros', { notice: SENT });
      if (code === 200) return navigate('/parametros', { notice: 'Nenhuma alteração para enviar.' });
      if (code === 400) {
        error.textContent = result?.error ?? 'Valor inválido.';
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return undefined;
      }

      const link =
        code === 409 && result?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(result.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      region.error(result?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });
    return node;
  }

  function block(item, canEdit) {
    const headingId = `pf-parametro-${item.chave.replace(/[^a-z0-9]/g, '-')}-titulo`;
    const details = el('dl', { class: 'pf-details' }, [
      el('dt', {}, ['Valor em vigor']),
      el('dd', {}, [
        item.valor === null
          ? 'Sem valor (aguardando a definição)'
          : item.ativo
            ? String(item.valor)
            : `${item.valor} (inativo: vale o valor inicial)`,
      ]),
      el('dt', {}, ['Origem']),
      el('dd', {}, [item.origem]),
    ]);
    const pending = item.pendente
      ? el('p', { class: 'pf-d10', role: 'note' }, [
          `Há um pedido de troca esperando aprovação${item.pendente.pedidoPor ? ` (pedido por ${item.pendente.pedidoPor})` : ''}. `,
          el('a', { href: `/aprovacoes/${encodeURIComponent(item.pendente.aprovacao)}`, 'data-link': '' }, ['Ver o pedido']),
        ])
      : null;
    return el('section', { class: 'pf-block', 'aria-labelledby': headingId }, [
      el('h2', { id: headingId }, [item.rotulo]),
      details,
      ...(pending ? [pending] : []),
      ...(canEdit && !item.pendente && item.tipo === 'integer' ? [form(item)] : []),
    ]);
  }

  async function load() {
    const { status: code, body: data } = await requestJson('GET', '/api/parametros');
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar os parâmetros.'));
      return;
    }

    body.replaceChildren(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'Toda troca de valor passa por aprovação antes de valer (D10); quem pede não aprova (D51).',
      ]),
      ...data.itens.map((item) => block(item, data.podeEditar)),
    );
  }

  load();
  return [title, status.node, body];
}
