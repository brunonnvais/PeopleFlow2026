// b8 (D55; P-107) — "Empresas do grupo": código da empresa (o mesmo do cadastro e da carga) × nome × inscrições. Liga o XML
// do eSocial ao cadastro (chave CPF + código da empresa). O DP inclui ou altera; vira pedido e o RH aprova. Sem regra aqui.
// 1.1-A14 (P-141): pessoa jurídica = CNPJ completo do estabelecimento (matriz ou filial); pessoa física = CPF do empregador e,
// se houver, o CAEPF. O CPF nunca volta do servidor: para alterar, digita-se de novo.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson } from '../api.js';
import { createGrid } from '../components/grid.js';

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
    const name = field('pf-empresa-nome', 'Nome', { maxlength: '100' });
    // 1.1-A15 (P-146): o CNPJ pode ter letras (IN RFB 2.229/2024): teclado de texto, em maiúsculas.
    const cnpj = field('pf-empresa-cnpj', 'CNPJ completo do estabelecimento (matriz ou filial; pode ter letras)', {
      maxlength: '18',
      autocapitalize: 'characters',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const cpf = field('pf-empresa-cpf', 'CPF do empregador', { inputmode: 'numeric', maxlength: '14', autocomplete: 'off' });
    const caepf = field('pf-empresa-caepf', 'CAEPF do estabelecimento (se houver)', { inputmode: 'numeric', maxlength: '18' });
    // Tipo do empregador: um grupo de opções; mostra só os campos do tipo escolhido.
    const typeName = 'pf-empresa-tipo';
    const option = (value, label) => {
      const radio = el('input', { type: 'radio', name: typeName, id: `${typeName}-${value}`, value });
      return { radio, node: el('div', { class: 'pf-picker-option' }, [radio, el('label', { for: radio.id }, [label])]) };
    };
    const pj = option('cnpj', 'Pessoa jurídica (CNPJ)');
    const pf = option('cpf', 'Pessoa física (CPF)');
    pj.radio.checked = true;
    const typeError = el('p', { id: `${typeName}-erro`, class: 'pf-field-error', hidden: '' });
    const type = el('fieldset', { class: 'pf-picker-results', 'aria-describedby': typeError.id }, [
      el('legend', {}, ['Tipo do empregador']),
      pj.node,
      pf.node,
      typeError,
    ]);
    const showFields = () => {
      const isCpf = pf.radio.checked;
      cnpj.node.hidden = isCpf;
      cpf.node.hidden = !isCpf;
      caepf.node.hidden = !isCpf;
    };
    pj.radio.addEventListener('change', showFields);
    pf.radio.addEventListener('change', showFields);
    showFields();
    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const node = el('form', { class: 'pf-form', novalidate: '' }, [
      region.node,
      code.node,
      name.node,
      type,
      cnpj.node,
      cpf.node,
      caepf.node,
      el('div', { class: 'pf-form-actions' }, [save]),
    ]);
    node.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      region.clear();
      save.disabled = true;
      const isCpf = pf.radio.checked;
      const { status: code202, body: result } = await requestJson('PUT', '/api/empresas', {
        codigo: code.input.value,
        nome: name.input.value,
        tipoEmpregador: isCpf ? 'cpf' : 'cnpj',
        ...(isCpf ? { cpf: cpf.input.value, caepf: caepf.input.value } : { cnpj: cnpj.input.value }),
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
          inputs: { codigo: code.input, nome: name.input, cnpj: cnpj.input, cpf: cpf.input, caepf: caepf.input, tipoEmpregador: pj.radio },
          idOf: (campo) =>
            ({
              codigo: code.input.id,
              nome: name.input.id,
              cnpj: cnpj.input.id,
              cpf: cpf.input.id,
              caepf: caepf.input.id,
              tipoEmpregador: pj.radio.id,
            })[campo] ?? campo,
          fallback: result.error,
        });
        return undefined;
      }

      region.error(result?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });
    return el('section', { class: 'pf-block', 'aria-labelledby': 'pf-empresa-form-titulo' }, [
      el('h2', { id: 'pf-empresa-form-titulo' }, ['Incluir ou alterar uma empresa']),
      el('p', { class: 'pf-muted' }, [
        'Para alterar, informe o código de uma empresa já listada e as inscrições de novo. Matriz e filial dividem a raiz do CNPJ e têm códigos diferentes; o CNPJ completo (ou o CAEPF) não pode repetir.',
      ]),
      node,
    ]);
  }

  async function load() {
    const { status: code, body: data } = await requestJson('GET', '/api/empresas?tamanho=5'); // versão e permissão do formulário
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar as empresas.'));
      return;
    }

    body.replaceChildren(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'O XML do eSocial identifica o empregador (raiz do CNPJ ou CPF) e o estabelecimento (CNPJ completo ou CAEPF); o cadastro, pelo código da empresa. Esta lista liga os dois (chave CPF + código da empresa, D55). Sem o estabelecimento no XML e com mais de um código na raiz, a checagem avisa "empresa ambígua" e não compara. Os valores reais vêm do DP (P-107).',
      ]),
      // QA do b8: a lista segue o padrão das outras (busca, filtros, ordenação, CSV; cartões no celular).
      createGrid({
        endpoint: '/api/empresas',
        exportEndpoint: '/api/empresas.csv',
        label: 'empresas',
        singular: 'empresa',
        gender: 'f',
        emptyText: 'Nenhuma empresa cadastrada: a checagem do eSocial recusa os arquivos até haver as empresas.',
      }),
      ...(data.podeEditar ? [form(data.versao)] : []),
    );
  }

  load();
  return [title, status.node, body];
}
