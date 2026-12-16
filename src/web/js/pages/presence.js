// Onda 3 / O3-3 (06, 07) — Presença pelo P2P: presentes agora (também para emergência e evacuação), presença × ponto (CLT)
// e a leitura do P2P. Sem regra aqui: ligação, contagem, escopo e a trava LGPD são do servidor. Celular primeiro (P2): números
// em blocos; listas no grid padrão (F38), que vira cartões no celular.
import { el } from '../dom.js';
import { createGrid } from '../components/grid.js';
import { createStatusRegion } from '../components/form-status.js';
import { stateView } from '../components/state.js';
import { requestJson } from '../api.js';
import { periodForm } from './time-records.js';

const br = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const brDateTime = (iso) => {
  if (!iso) return '—';
  const date = new Date(iso);
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
};

function tile(label, value) {
  return el('div', { class: 'pf-painel-numero' }, [el('strong', {}, [String(value)]), el('span', {}, [label])]);
}

const PARAMETER_HINT = 'As regras ficam em Configurações › Parâmetros.';

/** /presenca/agora */
export function presenceNowPage({ navigate }) {
  const summary = el('div', {}, [stateView('loading', 'Carregando quem está presente…')]);
  const refresh = el('button', { type: 'button', class: 'pf-button pf-button--view' }, ['Atualizar']);
  refresh.addEventListener('click', () => navigate(`/presenca/agora${window.location.search}`));
  const query = new URLSearchParams(window.location.search);
  query.set('tamanho', '5');
  requestJson('GET', `/api/presenca/agora?${query}`).then(({ status, body }) => {
    if (status !== 200) {
      summary.replaceChildren(stateView(status === 403 ? 'denied' : 'error', body?.error ?? 'Não foi possível carregar.'));
      return;
    }

    const t = body.totais;
    summary.replaceChildren(
      el('p', { class: 'pf-field-hint' }, [`Situação às ${body.em.time} de ${br(body.em.date)}, pelas passagens de hoje nas barreiras.`]),
      el('div', { class: 'pf-painel-numeros' }, [
        tile('Presentes', t.present),
        tile('No site', t.site),
        tile('No posto', t.posto),
        tile('Visitantes', t.visitors),
        tile('Sem ligação com o cadastro', t.unlinked),
        ...(body.regras.horasSemSaida === null ? [] : [tile('Entrada sem saída', t.noExit)]),
      ]),
      ...(t.units.length > 0
        ? [el('p', { class: 'pf-field-hint' }, [`Por unidade: ${t.units.map((item) => `${item.unit}: ${item.count}`).join(' · ')}.`])]
        : []),
      ...(body.regras.nota ? [el('p', { class: 'pf-field-hint pf-ponto-regras' }, [`${body.regras.nota} ${PARAMETER_HINT}`])] : []),
    );
  });
  return [
    el('h1', {}, ['Presentes agora']),
    el('p', { class: 'pf-field-hint' }, [
      'Quem passou hoje pelas barreiras e ainda não saiu. Serve também para emergências e evacuações: exporte a lista. Não substitui o ponto.',
    ]),
    el('div', { class: 'pf-form-actions' }, [refresh]),
    summary,
    createGrid({
      endpoint: '/api/presenca/agora',
      exportEndpoint: '/api/presenca/agora.csv',
      label: 'presentes agora',
      singular: 'pessoa',
      gender: 'f',
      emptyText: 'Ninguém presente pelas passagens de hoje.',
    }),
  ];
}

/** /presenca/ponto[?de&ate] */
export function presenceCheckPage({ navigate, takeFlash }) {
  const status = createStatusRegion({ notice: takeFlash?.() });
  const form = periodForm(navigate, '/presenca/ponto');
  const from = form.querySelector('#pf-ponto-de');
  const to = form.querySelector('#pf-ponto-ate');
  const info = el('div');
  const query = new URLSearchParams(window.location.search);
  query.set('tamanho', '5');
  requestJson('GET', `/api/presenca/ponto?${query}`).then(({ status, body }) => {
    if (status !== 200) {
      info.replaceChildren(stateView(status === 403 ? 'denied' : 'error', body?.error ?? 'Não foi possível carregar.'));
      return;
    }

    if (!from.value) from.value = body.de;
    if (!to.value) to.value = body.ate;
    // NSI-13: alerta antecipado — hoje entra na comparação, só como alerta (a justificativa abre a partir de amanhã)
    const todayLink = el(
      'a',
      {
        href: `/presenca/ponto?${new URLSearchParams({ de: body.hoje, ate: body.hoje })}`,
        'data-link': '',
        class: 'pf-button pf-button--view',
      },
      ['Hoje (alerta antecipado)'],
    );
    info.replaceChildren(
      el('p', { class: 'pf-field-hint' }, [`Período: ${br(body.de)} a ${br(body.ate)}.`]),
      ...(body.ate >= body.hoje
        ? [
            el('p', { class: 'pf-d10', role: 'note' }, [
              'Hoje é dia em andamento: a situação é só um alerta e pode mudar até o fim do dia. As marcações de hoje chegam pela leitura do RHiD; sem ela, hoje aparece como "Sem arquivo de ponto". A justificativa abre a partir de amanhã.',
            ]),
          ]
        : [el('div', { class: 'pf-form-actions' }, [todayLink])]),
      ...(body.regras.nota ? [el('p', { class: 'pf-field-hint pf-ponto-regras' }, [`${body.regras.nota} ${PARAMETER_HINT}`])] : []),
    );
  });
  // NSI-12: "Sem justificativa" só aparece onde quem vê é o gestor direto e pode justificar (o servidor decide)
  const justifyHref = (item) => {
    const [collaboratorId, date] = item.id.split('|');
    return `/presenca/ponto/justificar?${new URLSearchParams({ colaborador: collaboratorId, dia: date })}`;
  };
  return [
    el('h1', {}, ['Presença × ponto']),
    status.node,
    el('p', { class: 'pf-field-hint' }, [
      'Para os CLT: a primeira entrada e a última saída nas barreiras comparadas com as marcações do ponto importado. "Marcação sem passagem" é comum para quem trabalha fora das unidades com barreira. O ponto oficial continua sendo o do relógio.',
    ]),
    form,
    info,
    createGrid({
      endpoint: '/api/presenca/ponto',
      exportEndpoint: '/api/presenca/ponto.csv',
      label: 'presença × ponto',
      singular: 'dia',
      emptyText: 'Nenhuma passagem nem marcação no período.',
      rowAction: (item) =>
        item.justificativa === 'aberta'
          ? el('a', { href: justifyHref(item), 'data-link': '', class: 'pf-button pf-button--view pf-button--small' }, [
              'Justificar',
              el('span', { class: 'pf-visually-hidden' }, [` o dia de ${item.colaborador}`]),
            ])
          : el('span', { class: 'pf-muted' }, ['—']),
    }),
  ];
}

const TRIGGERS = { manual: 'Ler agora', scheduled: 'Agendada' };
const RUN_STATUS = { ok: 'concluída', failed: 'com falha', running: 'em andamento' };
const SOURCES = { simulador: 'simulador (dados fictícios)', api: 'API do P2P' };

/** /presenca/leitura */
export function presenceReadingPage({ navigate, takeFlash }) {
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', {}, [stateView('loading', 'Carregando a leitura do P2P…')]);

  function runLine(run) {
    const q = run.quantidades ?? {};
    const counts =
      run.situacao === 'ok'
        ? ` ${q.received ?? 0} recebidos, ${q.inserted ?? 0} novos, ${q.duplicates ?? 0} repetidos, ${q.invalid ?? 0} recusados; ligados ${q.linked ?? 0}, ambíguos ${q.ambiguous ?? 0}, não encontrados ${q.notFound ?? 0}.`
        : '';
    return el('li', {}, [
      `${brDateTime(run.inicio)} · ${TRIGGERS[run.gatilho] ?? run.gatilho} · ${RUN_STATUS[run.situacao] ?? run.situacao}.${counts}${run.mensagem ? ` ${run.mensagem}` : ''}`,
    ]);
  }

  requestJson('GET', '/api/presenca/leitura').then(({ status: code, body: data }) => {
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar.'));
      return;
    }

    const region = createStatusRegion();
    const button = el('button', { type: 'button', class: 'pf-button' }, ['Ler agora']);
    button.addEventListener('click', async () => {
      region.clear();
      button.disabled = true;
      const { status: result, body: run } = await requestJson('POST', '/api/presenca/leitura');
      button.disabled = false;
      if (result === 201) {
        navigate('/presenca/leitura', {
          notice: run.situacao === 'ok' ? 'Leitura concluída.' : `Leitura com falha. ${run.mensagem ?? ''}`.trim(),
        });
        return;
      }

      region.error(run?.error ?? 'Não foi possível ler agora.');
    });

    const state = !data.configurada
      ? 'A leitura está desligada neste ambiente: nenhuma origem do P2P foi configurada.'
      : data.lgpd.exigido && !data.lgpd.pronto
        ? 'A leitura de eventos reais espera a aprovação do tratamento "Eventos de acesso (P2P)" pelo encarregado, em Segurança › LGPD. Até lá, nada é lido.'
        : `Origem: ${SOURCES[data.origem] ?? data.origem}. A leitura roda sozinha a cada poucos minutos.`;
    const l = data.ligacoes;
    body.replaceChildren(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'Do P2P vêm só as passagens (quem, onde, quando, entrada ou saída). Nunca imagem, modelo ou dado biométrico.',
      ]),
      el('p', {}, [state]),
      el('div', { class: 'pf-painel-numeros' }, [
        tile('Passagens guardadas', data.eventos),
        tile('Ligadas ao cadastro', l.linked ?? 0),
        tile('Ambíguas', l.ambiguous ?? 0),
        tile('Não encontradas', l['not-found'] ?? 0),
      ]),
      el('p', { class: 'pf-field-hint' }, [
        'A passagem se liga ao colaborador pela matrícula e, quando a matrícula se repete, pela unidade do ponto de acesso. Visitante nunca se liga. As ambíguas ficam para o RH ligar à mão.',
      ]),
      ...(data.podeLer ? [region.node, el('div', { class: 'pf-form-actions' }, [button])] : []),
      el('section', { class: 'pf-painel-cartao' }, [
        el('h2', {}, ['Últimas leituras']),
        data.leituras.length > 0
          ? el('ul', { class: 'pf-painel-lista' }, data.leituras.map(runLine))
          : el('p', { class: 'pf-field-hint' }, ['Nenhuma leitura registrada ainda.']),
      ]),
    );
  });
  return [el('h1', {}, ['Leitura do P2P']), status.node, body];
}

/** /presenca/pendencias — O3-4 (AK-5): passagens sem ligação com o cadastro, por matrícula e local. */
export function presencePendingPage({ takeFlash }) {
  const status = createStatusRegion({ notice: takeFlash() });
  const linkHref = (item) => `/presenca/pendencias/ligar?${new URLSearchParams({ matricula: item.matricula, local: item.local })}`;
  return [
    el('h1', {}, ['Passagens sem ligação']),
    status.node,
    el('p', { class: 'pf-field-hint' }, [
      'Ambígua: a matrícula existe em mais de um colaborador e o local não desempatou; o RH escolhe quem é, e outra pessoa do RH aprova. Não encontrada: a matrícula não está no cadastro; completar o cadastro resolve na próxima leitura.',
    ]),
    createGrid({
      endpoint: '/api/presenca/pendencias',
      label: 'passagens sem ligação',
      singular: 'matrícula',
      gender: 'f',
      emptyText: 'Nenhuma passagem sem ligação.',
      rowAction: (item) =>
        item.situacao === 'ambigua' && !item.fila
          ? el('a', { href: linkHref(item), 'data-link': '', class: 'pf-button pf-button--view pf-button--small' }, [
              'Ligar',
              el('span', { class: 'pf-visually-hidden' }, [` a matrícula ${item.matricula}`]),
            ])
          : el('span', { class: 'pf-muted' }, [item.fila || '—']),
    }),
  ];
}

/** /presenca/pendencias/ligar?matricula&local — escolher o colaborador (vira pedido na fila). */
export function presenceLinkPage({ navigate }) {
  const params = new URLSearchParams(window.location.search);
  const region = createStatusRegion();
  const body = el('div', {}, [stateView('loading', 'Carregando os colaboradores com esta matrícula…')]);
  const query = new URLSearchParams({ matricula: params.get('matricula') ?? '', local: params.get('local') ?? '' });
  requestJson('GET', `/api/presenca/pendencias/candidatos?${query}`).then(({ status, body: data }) => {
    if (status !== 200) {
      body.replaceChildren(stateView(status === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar.'));
      return;
    }

    const select = el('select', { id: 'pf-ligar-colaborador', required: '' }, [
      el('option', { value: '' }, ['Escolha…']),
      ...data.candidatos.map((item) =>
        el('option', { value: item.id }, [
          [item.nome, item.empresa && `empresa ${item.empresa}`, item.unidade, item.centroCusto].filter(Boolean).join(' · '),
        ]),
      ),
    ]);
    const form = el('form', { class: 'pf-form', novalidate: '' }, [
      el('div', { class: 'pf-field' }, [el('label', { for: 'pf-ligar-colaborador' }, ['Colaborador']), select]),
      el('div', { class: 'pf-form-actions' }, [
        el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Pedir a ligação']),
        el('a', { href: '/presenca/pendencias', 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Voltar']),
      ]),
    ]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      region.clear();
      if (!select.value) {
        region.error('Escolha o colaborador.');
        return;
      }

      const { status: code, body: result } = await requestJson('POST', '/api/presenca/pendencias/ligar', {
        matricula: data.matricula,
        local: data.local,
        colaborador: select.value,
      });
      if (code === 202 || code === 200) {
        navigate('/presenca/pendencias', {
          notice:
            code === 202
              ? 'Pedido enviado. Outra pessoa do RH aprova; depois disso, as passagens desta matrícula neste local ficam ligadas.'
              : 'Passagens ligadas.',
        });
        return;
      }

      region.error(result?.error ?? 'Não foi possível pedir a ligação.');
    });
    body.replaceChildren(
      el('p', {}, [`Matrícula ${data.matricula}, local ${data.local}.`]),
      el('p', { class: 'pf-field-hint' }, [
        'Só aparecem os colaboradores ativos com esta matrícula. A escolha vale também para as próximas passagens desta matrícula neste local.',
      ]),
      region.node,
      form,
    );
  });
  return [el('h1', {}, ['Ligar passagens à mão']), body];
}

/** /presenca/ponto/justificar?colaborador&dia — NSI-12: o gestor direto escolhe o motivo; vira pedido na Central (RH). */
export function presenceJustifyPage({ navigate }) {
  const params = new URLSearchParams(window.location.search);
  const collaboratorId = params.get('colaborador') ?? '';
  const date = params.get('dia') ?? '';
  const region = createStatusRegion();
  const body = el('div', {}, [stateView('loading', 'Carregando o dia…')]);
  const query = new URLSearchParams({ colaborador: collaboratorId, dia: date });
  Promise.all([requestJson('GET', `/api/presenca/ponto/dia?${query}`), requestJson('GET', '/api/presenca/ponto/motivos')]).then(
    ([day, reasons]) => {
      const failed = [day, reasons].find((item) => item.status !== 200);
      if (failed) {
        const state = failed.status === 403 ? 'denied' : failed.status === 404 ? 'empty' : 'error';
        body.replaceChildren(stateView(state, failed.body?.error ?? 'Não foi possível carregar.'));
        return;
      }

      const row = day.body;
      if (row.justificativa !== 'aberta') {
        body.replaceChildren(stateView('empty', 'Não há o que justificar neste dia para este colaborador.'));
        return;
      }

      if (reasons.body.motivos.length === 0) {
        body.replaceChildren(
          stateView('empty', 'Nenhum motivo cadastrado. O RH cadastra em Cadastros do RH › Motivos de justificativa do ponto.'),
        );
        return;
      }

      const select = el('select', { id: 'pf-justificar-motivo', required: '' }, [
        el('option', { value: '' }, ['Escolha o motivo']),
        ...reasons.body.motivos.map((item) => el('option', { value: item.id }, [item.nome])),
      ]);
      const form = el('form', { class: 'pf-form', novalidate: '' }, [
        el('div', { class: 'pf-field' }, [el('label', { for: 'pf-justificar-motivo' }, ['Motivo']), select]),
        el('div', { class: 'pf-form-actions' }, [
          el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar justificativa']),
          el('a', { href: '/presenca/ponto', 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Voltar']),
        ]),
      ]);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        region.clear();
        if (!select.value) {
          region.error('Escolha o motivo.');
          return;
        }

        const { status: code, body: result } = await requestJson('POST', '/api/presenca/ponto/justificativas', {
          colaborador: collaboratorId,
          dia: date,
          motivo: select.value,
        });
        if (code === 202) {
          navigate('/presenca/ponto', { notice: 'Justificativa enviada para validação do RH na Central.' });
          return;
        }

        region.error(result?.error ?? 'Não foi possível enviar.');
      });
      const label = SITUATION_LABELS[row.situacao] ?? row.situacao;
      body.replaceChildren(
        el('p', {}, [`${row.colaborador}${row.centrocusto ? ` · ${row.centrocusto}` : ''} · ${br(date)}`]),
        el('p', { class: 'pf-field-hint' }, [
          `${label}. Barreiras: entrada ${row.entrada ?? '—'}, saída ${row.saida ?? '—'}. Ponto: ${row.marcacao1 ?? '—'}${row.marcacao2 ? ` a ${row.marcacao2}` : ''}.`,
        ]),
        el('p', { class: 'pf-field-hint' }, [
          'A justificativa só fica registrada no PeopleFlow, depois da validação do RH. O ajuste da marcação continua no sistema de ponto.',
        ]),
        region.node,
        form,
      );
    },
  );
  return [el('h1', {}, ['Justificar presença × ponto']), body];
}

const SITUATION_LABELS = {
  horario: 'Horário diferente',
  'sem-marcacao': 'Passagem sem marcação',
  'sem-passagem': 'Marcação sem passagem',
};
