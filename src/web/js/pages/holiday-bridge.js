// 1.1-C4.2 (45; 6.4) — Emenda de feriados: campanhas (o RH abre; vira pedido e outro RH aprova, E-Q1), andamento por gestor,
// resumo só com totais (E-Q4) e o formulário do gestor (celular primeiro, P2). Sem regra aqui: quem pode, validações, disparo
// e a cadeia RH → Diretoria são do servidor.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson } from '../api.js';

const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const statusBadge = (tone, text) => el('span', { class: `pf-status pf-status--${tone}` }, [text]);
const STATE_TONES = Object.freeze({ 'a-preencher': 'pendente', 'em-aprovacao': 'visto', devolvido: 'devolvida', aprovado: 'aprovada' });
const back = (href, label) => el('a', { href, 'data-link': '', class: 'pf-back-link' }, [`‹ ${label}`]);
const pct = (value) => `${String(value).replace('.', ',')}%`;

/** Tabela simples que vira cartões no celular (mesmas classes do grid, F38). */
function table(caption, columns, rows) {
  return el('section', { class: 'pf-grid' }, [
    el('div', { class: 'pf-grid-table-wrap' }, [
      el('table', { class: 'pf-grid-table' }, [
        el('caption', { class: 'pf-visually-hidden' }, [caption]),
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
          rows.map((row) =>
            el(
              'tr',
              {},
              columns.map(([label, value], index) =>
                el('td', { 'data-label': label, class: index === 0 ? 'pf-grid-principal' : '' }, [value(row)]),
              ),
            ),
          ),
        ),
      ]),
    ]),
  ]);
}

function details(pairs) {
  const list = el('dl', { class: 'pf-details' });
  for (const [label, value] of pairs) list.append(el('dt', {}, [label]), el('dd', {}, [value]));
  return list;
}

const effectSummary = (effect) =>
  `${effect.nome} — gera falta: ${effect.geraFalta}; desconta VA/VT e refeição: ${effect.descontaBeneficios}; férias: ${effect.debitaFerias}; compensação: ${effect.exigeCompensacao}`;

/** Lista de campanhas. */
export function holidayBridgePage({ user, takeFlash }) {
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando as campanhas…')]);
  requestJson('GET', '/api/emenda/campanhas').then(({ status: code, body: data }) => {
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar as campanhas.'));
      return;
    }

    const actions = can(user, 'holiday-bridge:create')
      ? [
          el('div', { class: 'pf-detail-actions' }, [
            el('a', { href: '/emenda/nova', 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Nova campanha']),
          ]),
        ]
      : [];
    body.replaceChildren(
      ...actions,
      data.itens.length === 0
        ? stateView('empty', 'Nenhuma campanha aberta.')
        : table(
            'Campanhas da emenda de feriados.',
            [
              [
                'Feriado',
                (item) =>
                  el('a', { href: `/emenda/${encodeURIComponent(item.id)}`, 'data-link': '' }, [`${item.feriado} — ${item.dataFeriado}`]),
              ],
              ['Data a emendar', (item) => item.dataEmenda],
              ['Escopo', (item) => `${item.local} · ${item.atividade}`],
              ['Prazo de resposta', (item) => item.prazo],
              [
                'Andamento',
                (item) =>
                  item.concluida ? statusBadge('aprovada', 'Concluída') : `${item.aprovados} de ${item.formularios} formulários aprovados`,
              ],
            ],
            data.itens,
          ),
    );
  });
  return [el('h1', {}, ['Emenda de feriados']), status.node, body];
}

/** Nova campanha (passo 1). */
export function holidayBridgeNewPage({ navigate }) {
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  requestJson('GET', '/api/emenda/opcoes').then(({ status: code, body: options }) => {
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', options?.error ?? 'Não foi possível carregar o formulário.'));
      return;
    }

    const region = createStatusRegion();
    const field = (id, label, control, hint = null) =>
      el('div', { class: 'pf-field' }, [
        el('label', { for: id }, [label]),
        ...(hint ? [el('p', { class: 'pf-muted', id: `${id}-dica` }, [hint])] : []),
        control,
        el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' }),
      ]);
    const select = (id, first, items) =>
      el('select', { id, 'aria-describedby': `${id}-erro` }, [
        el('option', { value: '' }, [first]),
        ...items.map(([value, label]) => el('option', { value }, [label])),
      ]);
    const controls = {
      feriado: select(
        'pf-emenda-feriado',
        'Escolha o feriado',
        options.feriados.map((item) => [
          item.id,
          `${item.nome} — ${item.data.split('-').reverse().join('/')} (${item.diaSemana}) · ${item.tipo}`,
        ]),
      ),
      dataEmenda: el('input', { id: 'pf-emenda-data', type: 'date', 'aria-describedby': 'pf-emenda-data-erro' }),
      tipoEfeito: select(
        'pf-emenda-efeito',
        'Escolha o tipo de efeito',
        options.tiposEfeito.map((item) => [item.id, item.nome]),
      ),
      local: select(
        'pf-emenda-local',
        'Todos os Locais',
        options.locais.map((item) => [item.codigo, item.nome]),
      ),
      atividade: select(
        'pf-emenda-atividade',
        'Todas as Atividades',
        options.atividades.map((item) => [item.codigo, item.nome]),
      ),
      prazo: el('input', { id: 'pf-emenda-prazo', type: 'date', 'aria-describedby': 'pf-emenda-prazo-erro' }),
    };
    const weekday = el('p', { class: 'pf-muted', 'aria-live': 'polite', hidden: '' });
    const showWeekday = () => {
      const value = controls.dataEmenda.value;
      weekday.hidden = !value;
      weekday.textContent = value
        ? `Dia da semana: ${new Date(`${value}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'UTC' })}`
        : '';
    };
    // a data a emendar vem sugerida pelo servidor (6.2) e pode ser ajustada
    controls.feriado.addEventListener('change', () => {
      const holiday = options.feriados.find((item) => item.id === controls.feriado.value);
      controls.dataEmenda.value = holiday?.sugestao ?? '';
      showWeekday();
    });
    controls.dataEmenda.addEventListener('input', showWeekday);
    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const form = el('form', { class: 'pf-form', novalidate: '' }, [
      el('p', { class: 'pf-d10', role: 'note' }, [
        'A campanha vale depois de aprovada por outra pessoa do RH; aí cada gestor do escopo recebe o formulário na Central.',
      ]),
      region.node,
      field(
        'pf-emenda-feriado',
        'Feriado (do calendário)',
        controls.feriado,
        options.feriados.length === 0 ? 'Nenhum feriado ativo: cadastre em Cadastros do RH › Feriados.' : null,
      ),
      field(
        'pf-emenda-data',
        'Data a emendar',
        controls.dataEmenda,
        'Sugerida: o dia útil entre o feriado e o fim de semana. Pode ajustar.',
      ),
      weekday,
      field(
        'pf-emenda-efeito',
        'Tipo de efeito',
        controls.tipoEfeito,
        options.tiposEfeito.length === 0 ? 'Nenhum tipo de efeito ativo: cadastre em Cadastros do RH › Tipos de efeito.' : null,
      ),
      field('pf-emenda-local', 'Local', controls.local),
      field('pf-emenda-atividade', 'Atividade', controls.atividade),
      field('pf-emenda-prazo', 'Prazo de resposta dos gestores', controls.prazo),
      el('div', { class: 'pf-form-actions' }, [
        save,
        el('a', { href: '/emenda', 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Cancelar']),
      ]),
    ]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      region.clear();
      save.disabled = true;
      const values = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value]));
      const { status: result, body: data } = await requestJson('POST', '/api/emenda/campanhas', values);
      save.disabled = false;
      if (result === 202)
        return navigate('/emenda', {
          notice: 'Campanha enviada para aprovação (outra pessoa do RH). Os formulários vão aos gestores depois de aprovada.',
        });
      if (result === 400 && data?.erros?.length) {
        const ids = {
          feriado: controls.feriado,
          dataEmenda: controls.dataEmenda,
          tipoEfeito: controls.tipoEfeito,
          local: controls.local,
          atividade: controls.atividade,
          prazo: controls.prazo,
        };
        region.fieldErrors({ errors: data.erros, inputs: ids, idOf: (campo) => ids[campo]?.id ?? campo, fallback: data.error });
        return undefined;
      }

      const link =
        result === 409 && data?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      region.error(data?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });
    body.replaceChildren(form);
  });
  return [el('h1', {}, ['Nova campanha da emenda']), body];
}

/** Detalhe: cabeçalho, andamento por gestor (passo 6) e, com tudo aprovado, o resumo só com totais (E-Q4). */
export function holidayBridgeDetailPage(id) {
  const title = el('h1', {}, ['Campanha da emenda']);
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando a campanha…')]);
  requestJson('GET', `/api/emenda/campanhas/${encodeURIComponent(id)}`).then(({ status: code, body: data }) => {
    if (code !== 200) {
      body.replaceChildren(
        stateView(code === 404 ? 'notFound' : code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar a campanha.', [
          back('/emenda', 'Voltar às campanhas'),
        ]),
      );
      return;
    }

    title.textContent = `Emenda: ${data.feriado}`;
    const totalsColumns = [
      ['Total', (row) => String(row.total)],
      ['Trabalharão', (row) => `${row.trabalharao} (${pct(row.trabalharaoPercentual)})`],
      ['Emendarão', (row) => `${row.emendarao} (${pct(row.emendaraoPercentual)})`],
    ];
    const nodes = [
      el('div', { class: 'pf-detail-actions' }, [back('/emenda', 'Voltar às campanhas')]),
      details([
        ['Feriado', `${data.feriado} — ${data.dataFeriado} · ${data.tipoFeriado}`],
        ['Data a emendar', data.dataEmenda],
        ['Tipo de efeito', effectSummary(data.tipoEfeito)],
        ['Escopo', `${data.local} · ${data.atividade}`],
        ['Prazo de resposta', data.prazo],
        [
          'Situação',
          data.concluida ? statusBadge('aprovada', 'Concluída: todos os formulários aprovados') : statusBadge('pendente', 'Em andamento'),
        ],
      ]),
      // QA da C4.2: escopo restrito — quem está sem centro de custo ficou fora; o RH completa em Pendências
      ...(data.foraDaCampanha > 0
        ? [
            el('p', { class: 'pf-d10', role: 'note' }, [
              `${data.foraDaCampanha} ${data.foraDaCampanha === 1 ? 'colaborador sem centro de custo ficou fora' : 'colaboradores sem centro de custo ficaram fora'} desta campanha; complete em `,
              el('a', { href: '/aprovacoes/pendencias', 'data-link': '' }, ['Pendências']),
              '.',
            ]),
          ]
        : []),
      el('h2', {}, ['Andamento por gestor']),
      table(
        'Formulários da campanha, um por gestor.',
        [
          ['Gestor', (row) => row.gestor],
          [
            'Situação',
            (row) =>
              el('span', {}, [
                statusBadge(STATE_TONES[row.situacao], row.situacaoRotulo),
                ...(row.etapa ? [` (${row.etapa})`] : []),
                ...(row.prazoVencido ? [' ', statusBadge('vencido', 'Prazo vencido')] : []),
              ]),
          ],
          ...totalsColumns,
          [
            'Pedido',
            (row) =>
              row.aprovacao
                ? el('a', { href: `/aprovacoes/${encodeURIComponent(row.aprovacao)}`, 'data-link': '' }, ['Abrir o pedido'])
                : '—',
          ],
        ],
        data.andamento,
      ),
    ];
    if (data.resumo) {
      nodes.push(
        el('h2', {}, ['Resumo de quem trabalhará e emendará']),
        el('p', { class: 'pf-muted' }, [
          `Só totais, sem nomes. Dias emendados aprovados: ${data.diasEmendados}. A divulgação é feita pelo RH, fora do sistema.`,
        ]),
        table(
          'Resumo por Local e Atividade, e o total do Grupo.',
          [['Local', (row) => row.local], ['Atividade', (row) => row.atividade], ...totalsColumns],
          [...data.resumo.linhas, { local: 'Grupo (total)', atividade: '—', ...data.resumo.grupo }],
        ),
        ...(data.podeExportar
          ? [
              el('p', {}, [
                el('a', { href: `/api/emenda/campanhas/${encodeURIComponent(id)}/resumo.csv`, class: 'pf-button', download: '' }, [
                  'Exportar o resumo (CSV)',
                ]),
              ]),
            ]
          : []),
      );
    } else {
      nodes.push(el('p', { class: 'pf-muted' }, ['O resumo sai quando todos os formulários estiverem aprovados.']));
    }

    body.replaceChildren(...nodes);
  });
  return [title, body];
}

/** Formulário do gestor (passos 3 e 4): Emendar Sim/Não para cada pessoa, totais ao vivo; envia para RH → Diretoria. */
export function holidayBridgeFormPage(id, { navigate }) {
  const title = el('h1', {}, ['Formulário da emenda']);
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o formulário…')]);
  requestJson('GET', `/api/emenda/formularios/${encodeURIComponent(id)}`).then(({ status: code, body: data }) => {
    if (code !== 200) {
      body.replaceChildren(
        stateView(code === 404 ? 'notFound' : 'error', data?.error ?? 'Não foi possível carregar o formulário.', [
          back('/aprovacoes/emenda', 'Voltar'),
        ]),
      );
      return;
    }

    const campaign = data.campanha;
    title.textContent = `Emenda: ${campaign.feriado}`;
    const region = createStatusRegion();
    const answers = new Map(data.linhas.map((row) => [row.colaborador, row.emendar]));
    const totals = el('p', { class: 'pf-approval-totals', role: 'status', 'aria-live': 'polite' });
    const showTotals = () => {
      const values = [...answers.values()];
      const total = values.length;
      const bridging = values.filter((value) => value === true).length;
      const working = values.filter((value) => value === false).length;
      const share = (part) => pct(total === 0 ? 0 : Math.round((part / total) * 1000) / 10);
      const missing = total - bridging - working;
      totals.textContent = `Total: ${total} · Trabalharão: ${working} (${share(working)}) · Emendarão: ${bridging} (${share(bridging)})${missing > 0 ? ` · Faltam marcar: ${missing}` : ''}`;
    };
    const rows = el(
      'ul',
      { class: 'pf-bridge-rows' },
      data.linhas.map((row, index) => {
        const name = `pf-emenda-${index}`;
        const option = (value, label) => {
          const radio = el('input', {
            type: 'radio',
            name,
            id: `${name}-${value ? 'sim' : 'nao'}`,
            ...(row.emendar === value ? { checked: '' } : {}),
            ...(data.podeEnviar ? {} : { disabled: '' }),
          });
          radio.addEventListener('change', () => {
            answers.set(row.colaborador, value);
            showTotals();
          });
          return el('div', { class: 'pf-picker-option' }, [radio, el('label', { for: radio.id }, [label])]);
        };
        return el('li', {}, [
          el('fieldset', { class: 'pf-bridge-row' }, [
            el('legend', {}, [
              el('strong', {}, [row.nome]),
              // E-Q7: o afastado aparece com a marca ao lado do nome (texto, nunca só a cor)
              ...(row.afastado ? [' ', el('span', { class: 'pf-status pf-status--devolvida' }, ['Afastado'])] : []),
              ...(row.marcaCentroCusto ? [' ', el('span', { class: 'pf-status pf-status--vencido' }, [row.marcaCentroCusto])] : []),
              ` — ${row.funcao}`,
            ]),
            el('p', { class: 'pf-muted' }, [`${row.local ?? '—'} · ${row.atividade ?? '—'}`]),
            el('div', { class: 'pf-bridge-options', role: 'presentation' }, [
              el('span', { class: 'pf-bridge-question' }, ['Emendar:']),
              option(true, 'Sim'),
              option(false, 'Não'),
            ]),
          ]),
        ]);
      }),
    );
    showTotals();
    const nodes = [
      el('div', { class: 'pf-detail-actions' }, [back('/aprovacoes/emenda', 'Voltar aos formulários')]),
      details([
        ['Feriado', `${campaign.feriado} — ${campaign.dataFeriado} · ${campaign.tipoFeriado}`],
        ['Data a emendar', campaign.dataEmenda],
        ['Local · Atividade', `${campaign.local} · ${campaign.atividade}`],
        ['Tipo de efeito', effectSummary(campaign.tipoEfeito)],
        ['Aprovadores', `Gestor: ${data.aprovadores.gestor} → ${data.aprovadores.rh} → ${data.aprovadores.diretoria}`],
        ['Prazo de resposta', data.prazo],
        [
          'Situação',
          el('span', {}, [
            statusBadge(STATE_TONES[data.situacao], data.situacaoRotulo),
            ...(data.etapa ? [` (${data.etapa})`] : []),
            ...(data.prazoVencido ? [' ', statusBadge('vencido', 'Prazo vencido')] : []),
          ]),
        ],
      ]),
      ...(data.motivoDevolucao ? [el('p', { class: 'pf-d10', role: 'note' }, [`Devolvido: ${data.motivoDevolucao}`])] : []),
      // 1.1-C4 parte 3: no período da procuração, quem preenche e envia é o procurador
      ...(data.procuracao
        ? [
            el('p', { class: 'pf-note', role: 'note' }, [
              `Procuração de ${data.gestor} para ${data.procuracao.procurador} até ${data.procuracao.ate}: quem preenche e envia é o procurador.`,
            ]),
          ]
        : []),
      ...(data.aprovacao
        ? [
            el('p', {}, [
              el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Abrir o pedido na Central']),
            ]),
          ]
        : []),
      region.node,
      totals,
      rows,
    ];
    if (data.podeEnviar) {
      const save = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
      save.addEventListener('click', async () => {
        if (save.disabled) return;
        region.clear();
        const respostas = Object.fromEntries([...answers].filter(([, value]) => value === true || value === false));
        save.disabled = true;
        const { status: result, body: reply } = await requestJson('POST', `/api/emenda/formularios/${encodeURIComponent(id)}/envio`, {
          respostas,
          versao: data.versao,
        });
        save.disabled = false;
        if (result === 202)
          return navigate('/aprovacoes/emenda', { notice: 'Formulário enviado. Segue para o RH e depois para a Diretoria.' });
        region.error(reply?.error ?? 'Não foi possível enviar agora.');
        return undefined;
      });
      nodes.push(el('div', { class: 'pf-form-actions' }, [save]));
    }

    body.replaceChildren(...nodes);
  });
  return [title, body];
}
