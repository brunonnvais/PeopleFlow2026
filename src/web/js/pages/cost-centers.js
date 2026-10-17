// 1.1-A (03; 7.1; R-05) — Centros de custo: cópia SOMENTE LEITURA do ERP (Vértice; hoje o simulador fictício) e o registro
// das sincronizações (ADMIN). Sem regra aqui: o que aparece e quem pode o quê vem do servidor.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson } from '../api.js';
import { createGrid } from '../components/grid.js';

const STATUS_TEXT = Object.freeze({ ok: 'concluída', partial: 'concluída com falhas', failed: 'falhou' });
const when = (iso) =>
  new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
    .format(new Date(iso))
    .replace(',', '');

/** QA da A: a data dos dados é a da última sincronização concluída; a falha da última tentativa aparece ao lado. */
function freshnessText(data) {
  const failed = data.ultimaTentativaFalhou ? ' (a última tentativa falhou; o TI já foi avisado no registro)' : '';
  if (!data.atualizadoEm) return `Ainda não houve sincronização concluída${failed}.`;
  return `Dados atualizados em ${when(data.atualizadoEm)}${failed}.`;
}

/** Lista dos centros de custo ativos (grid padrão). */
export function costCentersPage({ takeFlash }) {
  const title = el('h1', {}, ['Centros de custo']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando os centros de custo…')]);

  async function load() {
    const { status: code, body: data } = await requestJson('GET', '/api/centros-de-custo?tamanho=5');
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar os centros de custo.'));
      return;
    }

    const sync = data.sincronizacaoLigada
      ? freshnessText(data)
      : 'A sincronização está desligada: nenhuma origem configurada. A lista mostra a última cópia recebida.';
    body.replaceChildren(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'Cópia somente leitura do cadastro de centros de custo do ERP (Vértice). Nada é criado, alterado ou inativado aqui: toda mudança nasce no ERP e chega pela sincronização. Só os centros de custo ativos aparecem.',
      ]),
      el('p', { class: 'pf-muted' }, [
        sync,
        ...(data.podeVerSincronizacoes
          ? [' ', el('a', { href: '/centros-de-custo/sincronizacoes', 'data-link': '' }, ['Ver o registro das sincronizações'])]
          : []),
      ]),
      createGrid({
        endpoint: '/api/centros-de-custo',
        exportEndpoint: '/api/centros-de-custo.csv',
        label: 'centros de custo',
        singular: 'centro de custo',
        emptyText: 'Nenhum centro de custo ativo na cópia. Veja o registro das sincronizações.',
      }),
    );
  }

  load();
  return [title, status.node, body];
}

/** Registro das sincronizações (7.1: visível ao administrador) e o "Sincronizar agora". */
export function costCenterSyncPage({ navigate, takeFlash }) {
  const title = el('h1', {}, ['Sincronizações dos centros de custo']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o registro…')]);

  function runButton(label, tipo, region) {
    const button = el('button', { type: 'button', class: 'pf-button' }, [label]);
    button.addEventListener('click', async () => {
      region.clear();
      button.disabled = true;
      const { status: code, body: result } = await requestJson('POST', '/api/centros-de-custo/sincronizacoes', { tipo });
      button.disabled = false;
      if (code === 200) {
        const counts = result.contagens;
        const summary = `Sincronização ${STATUS_TEXT[result.situacao] ?? result.situacao}: ${counts.received} recebidos, ${counts.inserted} novos, ${counts.updated} alterados, ${counts.inactivated} inativados, ${counts.invalid} recusados.`;
        navigate('/centros-de-custo/sincronizacoes', { notice: result.mensagem ? `${summary} ${result.mensagem}` : summary });
        return;
      }

      region.error(result?.error ?? 'Não foi possível sincronizar agora.');
    });
    return button;
  }

  function failures(run) {
    if (!run?.falhas?.length) return [];
    return [
      el('section', { class: 'pf-block', 'aria-labelledby': 'pf-cc-falhas' }, [
        el('h2', { id: 'pf-cc-falhas' }, ['Falhas da última sincronização']),
        el(
          'ul',
          {},
          run.falhas.map((failure) => el('li', {}, [`${failure.code ?? '(sem código)'}: ${failure.reason}`])),
        ),
      ]),
    ];
  }

  async function load() {
    const [{ status: code, body: data }, { body: copy }] = await Promise.all([
      requestJson('GET', '/api/centros-de-custo/sincronizacoes?tamanho=5'),
      requestJson('GET', '/api/centros-de-custo?tamanho=5'),
    ]);
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar o registro.'));
      return;
    }

    const region = createStatusRegion();
    const actions = data.podeSincronizar
      ? [
          el('section', { class: 'pf-block', 'aria-labelledby': 'pf-cc-sincronizar' }, [
            el('h2', { id: 'pf-cc-sincronizar' }, ['Sincronizar agora']),
            region.node,
            ...(data.sincronizacaoLigada
              ? [
                  el('p', { class: 'pf-muted' }, [
                    'Alterados: busca só o que mudou desde a última data recebida. Conciliação completa: busca tudo e marca quem não veio como ausente.',
                  ]),
                  el('div', { class: 'pf-form-actions' }, [
                    runButton('Sincronizar agora (alterados)', 'alterados', region),
                    runButton('Conciliação completa', 'completa', region),
                  ]),
                ]
              : [el('p', { class: 'pf-muted' }, ['A sincronização está desligada: nenhuma origem dos centros de custo foi configurada.'])]),
          ]),
        ]
      : [];
    body.replaceChildren(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'De hora em hora o PeopleFlow busca os centros de custo alterados no ERP; uma vez por dia faz a conciliação completa. Nada é excluído: o inativo fica guardado e some da lista; quem não veio na conciliação fica marcado como ausente.',
      ]),
      ...actions,
      ...failures(copy?.ultimaSincronizacao),
      createGrid({
        endpoint: '/api/centros-de-custo/sincronizacoes',
        label: 'sincronizações',
        singular: 'sincronização',
        gender: 'f',
        emptyText: 'Nenhuma sincronização registrada ainda.',
      }),
      el('p', {}, [el('a', { href: '/centros-de-custo', 'data-link': '' }, ['Voltar aos centros de custo'])]),
    );
  }

  load();
  return [title, status.node, body];
}
