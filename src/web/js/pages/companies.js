// b8 (D55; P-107) — "Empresas do grupo": código da empresa (o mesmo do cadastro e da carga) × raiz do CNPJ × nome. Liga o XML
// do eSocial ao cadastro (chave CPF + código da empresa). O DP inclui ou altera; vira pedido e o RH aprova. Sem regra aqui.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson } from '../api.js';

const SENT = 'Enviado para aprovação (RH). A lista só muda depois de aprovada.';

/** @param {{ navigate: Function, takeFlash: () => string|null }} context */
export function companiesPage({ navigate, takeFlash }) {
  const title = el('h1', {}, ['Empresas do grupo']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando as empresas…')]);

  function form(version) {
    const region = createStatusRegion();
    const field = (id, label, attrs = {}) => {
      const input = el('input', { id, type: 'text', 'aria-describedby': `${id}-erro`, ...attrs });
      return {
        input,
        node: el('div', { class: 'pf-field' }, [
          el('label', { for: id }, [label]),
          input,
          el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' }),
        ]),
      };
    };
    const code = field('pf-empresa-codigo', 'Código da empresa (o mesmo do cadastro e da carga)', { maxlength: '20' });
    const root = field('pf-empresa-cnpj', 'Raiz do CNPJ (8 primeiros dígitos)', { inputmode: 'numeric', maxlength: '10' });
    const name = field('pf-empresa-nome', 'Nome', { maxlength: '100' });
    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const node = el('form', { class: 'pf-form', novalidate: '' }, [
      region.node,
      code.node,
      root.node,
      name.node,
      el('div', { class: 'pf-form-actions' }, [save]),
    ]);
    node.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      region.clear();
      save.disabled = true;
      const { status: code202, body: result } = await requestJson('PUT', '/api/empresas', {
        codigo: code.input.value,
        cnpjRaiz: root.input.value,
        nome: name.input.value,
        versao: version,
      });
      save.disabled = false;
      if (code202 === 202) return navigate('/empresas', { notice: SENT });
      if (code202 === 200) return navigate('/empresas', { notice: 'Nenhuma alteração para enviar.' });
      const link =
        code202 === 409 && result?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(result.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      if (result?.erros?.length && code202 === 400) {
        region.fieldErrors({
          errors: result.erros,
          inputs: { codigo: code.input, cnpjRaiz: root.input, nome: name.input },
          idOf: (campo) => ({ codigo: code.input.id, cnpjRaiz: root.input.id, nome: name.input.id })[campo] ?? campo,
          fallback: result.error,
        });
        return undefined;
      }

      region.error(result?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });
    return el('section', { class: 'pf-block', 'aria-labelledby': 'pf-empresa-form-titulo' }, [
      el('h2', { id: 'pf-empresa-form-titulo' }, ['Incluir ou alterar uma empresa']),
      el('p', { class: 'pf-muted' }, ['Para alterar, informe o código de uma empresa já listada. A raiz do CNPJ não pode repetir.']),
      node,
    ]);
  }

  async function load() {
    const { status: code, body: data } = await requestJson('GET', '/api/empresas');
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar as empresas.'));
      return;
    }

    const rows = data.itens.map((item) =>
      el('tr', {}, [
        el('td', { 'data-label': 'Código', class: 'pf-grid-principal' }, [item.codigo]),
        el('td', { 'data-label': 'Raiz do CNPJ' }, [item.cnpjRaiz]),
        el('td', { 'data-label': 'Nome' }, [item.nome]),
      ]),
    );
    body.replaceChildren(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'O XML do eSocial identifica a empresa pela raiz do CNPJ; o cadastro, pelo código da empresa. Esta lista liga os dois (chave CPF + código da empresa, D55). Os valores reais vêm do DP (P-107).',
      ]),
      data.itens.length === 0
        ? stateView('empty', 'Nenhuma empresa cadastrada: a checagem do eSocial recusa os arquivos até haver as empresas.')
        : el('section', { class: 'pf-grid' }, [
            el('div', { class: 'pf-grid-table-wrap' }, [
              el('table', { class: 'pf-grid-table' }, [
                el('caption', { class: 'pf-visually-hidden' }, ['Empresas do grupo']),
                el('thead', {}, [
                  el(
                    'tr',
                    {},
                    ['Código', 'Raiz do CNPJ', 'Nome'].map((label) => el('th', { scope: 'col', class: 'pf-grid-th-static' }, [label])),
                  ),
                ]),
                el('tbody', {}, rows),
              ]),
            ]),
          ]),
      ...(data.podeEditar ? [form(data.versao)] : []),
    );
  }

  load();
  return [title, status.node, body];
}
