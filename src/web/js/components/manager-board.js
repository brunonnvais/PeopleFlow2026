// 1.2.10 (Bruno, 07/12) — quadro "Gestores" do organograma: um cartão por centro de custo ativo, com a pessoa gestora em
// uma de 3 formas (a ficha; só o nome provisório, "provisório: falta cadastro"; ou só o usuário que aprova) e "sem gestor".
// Uma faixa só na aba, enquanto houver gestor só com o nome. Quem mantém (RH, ADMIN) altera por cartão ou carrega a planilha
// "gestor por centro de custo" (prévia; UM pedido; outra pessoa do RH aprova). Só apresentação: as regras estão no servidor.
import { el } from '../dom.js';
import { requestJson, uploadFile } from '../api.js';
import { createStatusRegion } from './form-status.js';
import { openInline } from './inline-dialog.js';

const KIND_LABEL = Object.freeze({ ficha: 'ficha', provisorio: 'provisório: falta cadastro', usuario: 'só o usuário que aprova' });
const LOAD_STATUS = Object.freeze({ nova: 'Nova', alterada: 'Alterada', igual: 'Igual (nada muda)', erro: 'Erro' });
const MAX_BYTES = 1024 * 1024;
const SENT = 'Enviado para aprovação: outra pessoa do RH aprova. O quadro só muda depois de aprovado.';
const plural = (n, one, many) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
const fold = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Formulário de um cartão: a ficha (Empresa + Matrícula) ou só o nome provisório; retirar, se houver pessoa. */
function editForm(row, { reload, say }) {
  const id = `pf-mgr-${row.centroCusto.replace(/[^A-Za-z0-9]/g, '-')}`;
  const region = createStatusRegion();
  const kind = (value, label, checked) => {
    const radio = el('input', { type: 'radio', name: `${id}-forma`, id: `${id}-${value}`, value });
    radio.checked = checked;
    return [radio, el('label', { for: radio.id }, [label])];
  };
  const isName = row.gestor?.forma === 'provisorio' || !row.gestor;
  const [fichaRadio, fichaLabel] = kind('ficha', 'Ficha do colaborador', !isName);
  const [nameRadio, nameLabel] = kind('provisorio', 'Só o nome (provisório: falta cadastro)', isName);
  const company = el('input', { id: `${id}-empresa`, name: 'empresa', autocomplete: 'off' });
  const registration = el('input', { id: `${id}-matricula`, name: 'matricula', autocomplete: 'off' });
  const name = el('input', { id: `${id}-nome`, name: 'nome', autocomplete: 'off', maxlength: '200' });
  if (row.gestor?.forma === 'provisorio') name.value = row.gestor.nome;
  const fichaFields = el('div', { class: 'pf-mgr-fields' }, [
    el('div', { class: 'pf-field' }, [el('label', { for: company.id }, ['Empresa']), company]),
    el('div', { class: 'pf-field' }, [el('label', { for: registration.id }, ['Matrícula']), registration]),
  ]);
  const nameFields = el('div', { class: 'pf-mgr-fields' }, [
    el('div', { class: 'pf-field' }, [el('label', { for: name.id }, ['Nome do gestor']), name]),
  ]);
  const sync = () => {
    fichaFields.hidden = !fichaRadio.checked;
    nameFields.hidden = !nameRadio.checked;
  };
  fichaRadio.addEventListener('change', sync);
  nameRadio.addEventListener('change', sync);
  sync();

  const send = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
  const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
  const remove = row.versao > 0 ? el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Retirar o gestor']) : null;
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('fieldset', { class: 'pf-picker-results' }, [
      el('legend', {}, ['Quem é o gestor']),
      el('div', { class: 'pf-picker-option' }, [fichaRadio, fichaLabel]),
      el('div', { class: 'pf-picker-option' }, [nameRadio, nameLabel]),
    ]),
    fichaFields,
    nameFields,
    el('p', { class: 'pf-d10', role: 'note' }, ['Vai para aprovação: outra pessoa do RH aprova. Trocar o nome pela ficha também.']),
    el('div', { class: 'pf-form-actions' }, [send, cancel, ...(remove ? [remove] : [])]),
    region.node,
  ]);
  const dialog = el('dialog', { class: 'pf-dialog', 'aria-label': `Gestor do centro de custo ${row.centroCusto}` }, [
    el('h3', {}, [`Gestor do centro de custo ${row.centroCusto}`]),
    form,
  ]);

  const done = async (code, body) => {
    if (code === 202) {
      dialog.close();
      say(SENT);
      await reload();
      return;
    }
    region.error(code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (body?.error ?? 'Não foi possível enviar.'));
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    region.clear();
    send.disabled = true;
    const payload = fichaRadio.checked
      ? { centroCusto: row.centroCusto, empresa: company.value, matricula: registration.value, versao: row.versao }
      : { centroCusto: row.centroCusto, nomeProvisorio: name.value, versao: row.versao };
    const { status: code, body } = await requestJson('PUT', '/api/organograma/gestores/pessoa', payload);
    send.disabled = false;
    await done(code, body);
  });
  remove?.addEventListener('click', async () => {
    region.clear();
    remove.disabled = true;
    const { status: code, body } = await requestJson('DELETE', '/api/organograma/gestores/pessoa', {
      centroCusto: row.centroCusto,
      versao: row.versao,
    });
    remove.disabled = false;
    await done(code, body);
  });
  cancel.addEventListener('click', () => dialog.close());
  return dialog;
}

function card(row, options) {
  const manager = row.gestor;
  const who = manager
    ? manager.forma === 'ficha' && manager.colaborador
      ? el('a', { href: `/colaboradores/${encodeURIComponent(manager.colaborador)}`, 'data-link': '', class: 'pf-mgr-name' }, [
          manager.nome,
        ])
      : el('strong', { class: 'pf-mgr-name' }, [manager.nome])
    : el('span', { class: 'pf-mgr-name pf-mgr-name--none' }, ['Sem gestor']);
  const tag = manager
    ? [el('span', { class: `pf-mgr-tag pf-mgr-tag--${manager.forma}` }, [KIND_LABEL[manager.forma] ?? manager.forma])]
    : [];
  const parts = [
    el('p', { class: 'pf-mgr-code' }, [row.centroCusto]),
    el('p', { class: 'pf-mgr-desc' }, [row.descricao || '—']),
    el('p', { class: 'pf-mgr-who' }, [who, ...tag]),
    ...(row.aprovador ? [el('p', { class: 'pf-mgr-approver pf-muted' }, [`Aprova: ${row.aprovador}`])] : []),
  ];
  if (options.canEdit) {
    const open = el('button', { type: 'button', class: 'pf-button pf-button--cancel pf-mgr-edit' }, ['Alterar gestor']);
    const dialog = editForm(row, options);
    open.addEventListener('click', () => openInline(dialog));
    dialog.addEventListener('close', () => open.focus());
    parts.push(open, dialog);
  }
  return el(
    'li',
    { class: `pf-mgr-card${manager ? ` pf-mgr-card--${manager.forma}` : ' pf-mgr-card--none'}`, 'data-centro': row.centroCusto },
    parts,
  );
}

/** Planilha "gestor por centro de custo": prévia (nada gravado) e, sem erro, UM pedido (outra pessoa do RH aprova). */
function loadPanel({ reload, say }) {
  const status = createStatusRegion();
  const input = el('input', {
    id: 'pf-mgr-arquivo',
    type: 'file',
    accept: '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'aria-describedby': 'pf-mgr-arquivo-dica',
  });
  const check = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Conferir planilha']);
  const result = el('div', {});
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('div', { class: 'pf-field' }, [
      el('label', { for: input.id }, ['Planilha "gestor por centro de custo" (.xlsx ou CSV)']),
      el('p', { id: 'pf-mgr-arquivo-dica', class: 'pf-field-hint' }, [
        'Colunas pelo nome: "Centro de custo", "Gestor", "Empresa" e "Matrícula". Com Empresa e Matrícula, vale a ficha; sem as duas, o nome entra como provisório. Até 1 MB.',
      ]),
      input,
    ]),
    el('div', { class: 'pf-form-actions' }, [check]),
    status.node,
  ]);

  const failed = (code, body) =>
    status.error(
      code === 0 ? 'Não foi possível enviar. Verifique a conexão e tente novamente.' : (body?.error ?? 'Não foi possível ler a planilha.'),
    );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    status.clear();
    result.replaceChildren();
    const file = input.files?.[0];
    if (!file) return status.error('Escolha a planilha (.xlsx) ou o arquivo CSV.');
    if (file.size > MAX_BYTES) return status.error('O arquivo passa de 1 MB.');
    check.disabled = true;
    const { status: code, body } = await uploadFile('/api/organograma/gestores/planilha', file);
    check.disabled = false;
    if (code !== 200) return failed(code, body);
    result.replaceChildren(preview(body, file));
    return undefined;
  });

  function preview(body, file) {
    const t = body.totais;
    const changes = t.novas + t.alteradas;
    const columns = [
      ['Linha', (row) => String(row.linha)],
      ['Centro de custo', (row) => row.centroCusto || '—'],
      ['Gestor', (row) => row.gestor || '—'],
      ['Forma', (row) => (row.forma ? KIND_LABEL[row.forma] : '—')],
      ['Antes', (row) => row.anterior ?? '—'],
      ['Situação', (row) => LOAD_STATUS[row.situacao] ?? row.situacao],
      ['Erro', (row) => row.erro ?? '—'],
    ];
    const table = el('table', { class: 'pf-grid-table' }, [
      el('caption', { class: 'pf-visually-hidden' }, ['Linhas da planilha de gestores.']),
      el('thead', {}, [
        el(
          'tr',
          {},
          columns.map(([label]) => el('th', { scope: 'col' }, [label])),
        ),
      ]),
      el(
        'tbody',
        {},
        body.linhas.map((row) =>
          el(
            'tr',
            {},
            columns.map(([label, value], index) =>
              el('td', { 'data-label': label, class: index === 0 ? 'pf-grid-principal' : '' }, [value(row)]),
            ),
          ),
        ),
      ),
    ]);
    const nodes = [
      el('h3', {}, ['Prévia (nada foi gravado)']),
      el('p', { class: 'pf-muted', role: 'status', 'data-totais': '' }, [
        `${plural(t.linhas, 'linha', 'linhas')}: ${plural(t.ficha, 'por ficha', 'por ficha')}, ${plural(t.provisorio, 'provisório', 'provisórios')}, ${plural(t.erros, 'com erro', 'com erro')}. `,
        `Depois da carga: ${plural(t.semGestorDepois, 'centro de custo', 'centros de custo')} sem gestor, de ${t.centrosAtivos.toLocaleString('pt-BR')} ativos.`,
      ]),
      el('section', { class: 'pf-grid' }, [el('div', { class: 'pf-grid-table-wrap' }, [table])]),
    ];
    if (t.erros > 0) {
      nodes.push(
        el('p', { class: 'pf-field-error' }, ['A planilha tem linhas com erro: corrija e confira de novo. Com erro, nada é enviado.']),
      );
      return el('div', {}, nodes);
    }
    if (changes === 0) {
      nodes.push(el('p', { class: 'pf-muted' }, ['Nada novo: todos os centros de custo da planilha já têm esse gestor.']));
      return el('div', {}, nodes);
    }
    const send = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, [
      `Enviar para aprovação (${plural(changes, 'centro de custo', 'centros de custo')})`,
    ]);
    send.addEventListener('click', async () => {
      status.clear();
      send.disabled = true;
      const { status: code, body: sent } = await uploadFile('/api/organograma/gestores/planilha?enviar=1', file);
      if (code === 202) {
        result.replaceChildren();
        form.reset();
        say('Planilha enviada para aprovação: um pedido para o lote; outra pessoa do RH aprova. O quadro só muda depois de aprovado.');
        await reload();
        return;
      }
      send.disabled = false;
      if (code === 409 && sent?.codigo === 'pendente') {
        status.error('Já existe uma planilha de gestores aguardando aprovação. Espere a decisão e envie de novo.');
        return;
      }
      failed(code, sent);
    });
    nodes.push(
      el('p', { class: 'pf-d10', role: 'note' }, ['Um único pedido para o lote; outra pessoa do RH aprova (quem envia não aprova).']),
      el('div', { class: 'pf-form-actions' }, [send]),
    );
    return el('div', {}, nodes);
  }

  return el('section', { class: 'pf-block pf-mgr-load', 'aria-labelledby': 'pf-mgr-load-titulo' }, [
    el('h2', { id: 'pf-mgr-load-titulo' }, ['Carregar gestores por planilha']),
    form,
    result,
  ]);
}

/**
 * @param {{ faixa: string|null, totais: object, linhas: object[], podeEditar: boolean }} data
 * @param {{ reload: () => Promise<void>, say: (text: string) => void }} actions
 */
export function managerBoard(data, { reload, say }) {
  const t = data.totais;
  const options = { canEdit: data.podeEditar === true, reload, say };
  const search = el('input', { id: 'pf-mgr-busca', type: 'search', autocomplete: 'off' });
  const list = el(
    'ul',
    { class: 'pf-mgr-board', 'aria-label': 'Gestores por centro de custo' },
    data.linhas.map((row) => card(row, options)),
  );
  const empty = el('p', { class: 'pf-muted', hidden: '' }, ['Nenhum centro de custo encontrado.']);
  search.addEventListener('input', () => {
    const wanted = fold(search.value.trim());
    let shown = 0;
    data.linhas.forEach((row, index) => {
      const text = fold(`${row.centroCusto} ${row.descricao} ${row.gestor?.nome ?? 'sem gestor'}`);
      const visible = wanted === '' || text.includes(wanted);
      list.children[index].hidden = !visible;
      if (visible) shown += 1;
    });
    empty.hidden = shown > 0;
  });
  const totals = [
    plural(t.ficha, 'com gestor por ficha', 'com gestor por ficha'),
    plural(t.provisorio, 'com gestor provisório', 'com gestor provisório'),
    ...(t.soUsuario > 0 ? [plural(t.soUsuario, 'só com o usuário que aprova', 'só com o usuário que aprova')] : []),
    plural(t.semGestor, 'sem gestor', 'sem gestor'),
  ];
  return [
    ...(data.faixa
      ? [
          el('p', { class: 'pf-note pf-mgr-banner', role: 'note' }, [
            el('strong', {}, [data.faixa]),
            ` — ${plural(t.provisorio, 'centro de custo com gestor só pelo nome', 'centros de custo com gestor só pelo nome')} (falta cadastro).`,
          ]),
        ]
      : []),
    el('p', { class: 'pf-muted', 'data-mgr-totais': '' }, [
      `${plural(t.centros, 'centro de custo ativo', 'centros de custo ativos')}: ${totals.join(', ')}.`,
    ]),
    el('div', { class: 'pf-field pf-mgr-search' }, [el('label', { for: search.id }, ['Buscar centro de custo ou gestor']), search]),
    list,
    empty,
    ...(options.canEdit ? [loadPanel({ reload, say })] : []),
  ];
}
