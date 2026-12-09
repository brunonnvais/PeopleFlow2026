// Onda 3 / O3-2 (30) — Painel do gestor: a hierarquia abaixo de quem está logado (centros de custo diretos e abaixo),
// pessoas por regime, ausências (hoje, próximos dias e pedidos na fila) e desligamentos. Celular primeiro (P2): números em
// blocos e uma seção por cartão. Sem regra aqui: hierarquia, escopo e contagens são do servidor.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { requestJson } from '../api.js';

const br = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const period = (item) => (item.de === item.ate ? br(item.de) : `${br(item.de)} a ${br(item.ate)}`);

function tile(label, value) {
  return el('div', { class: 'pf-painel-numero' }, [el('strong', {}, [String(value)]), el('span', {}, [label])]);
}

function card(title, children, empty) {
  return el('section', { class: 'pf-painel-cartao' }, [
    el('h2', {}, [title]),
    ...(children.length > 0 ? children : [el('p', { class: 'pf-field-hint' }, [empty])]),
  ]);
}

const list = (items, line) =>
  items.length > 0
    ? [
        el(
          'ul',
          { class: 'pf-painel-lista' },
          items.map((item) => el('li', {}, line(item))),
        ),
      ]
    : [];

/** /painel-gestor */
export function managerPanelPage() {
  const holder = el('div', {}, [stateView('loading', 'Carregando o painel…')]);
  requestJson('GET', '/api/painel-gestor').then(({ status, body }) => {
    if (status !== 200) {
      holder.replaceChildren(stateView('error', body?.error ?? 'Não foi possível abrir o painel.'));
      return;
    }

    if (body.centros.length === 0) {
      holder.replaceChildren(
        el('p', { class: 'pf-field-hint' }, ['Você ainda não está como gestor de nenhum centro de custo. O RH faz esse vínculo.']),
      );
      return;
    }

    const t = body.totais;
    const direct = body.centros.filter((item) => item.direto);
    const below = body.centros.filter((item) => !item.direto);
    holder.replaceChildren(
      el('p', { class: 'pf-field-hint' }, [
        `Atualizado agora. Centros de custo: ${direct.length} seu(s) e ${below.length} abaixo, pelos gestores da sua equipe.`,
      ]),
      el('div', { class: 'pf-painel-numeros' }, [
        tile('Pessoas', t.pessoas),
        tile('Afastados', t.afastados),
        tile('Ausentes hoje', t.ausentesHoje),
        tile('Pedidos na fila', t.pedidosNaFila),
        tile('Desligados', t.desligados),
      ]),
      el('div', { class: 'pf-painel-cartoes' }, [
        card(
          'Pessoas por vínculo',
          list(body.regimes, (item) => [
            el('strong', {}, [item.regime]),
            ` — ${item.ativos} ativo(s)${item.afastados > 0 ? `, ${item.afastados} afastado(s)` : ''}`,
          ]),
          'Ninguém na hierarquia.',
        ),
        card(
          `Ausentes hoje (${br(body.hoje)})`,
          list(body.ausentesHoje, (item) => [el('strong', {}, [item.nome]), ` — ${item.tipo}, até ${br(item.ate)}`]),
          'Ninguém ausente hoje.',
        ),
        card(
          `Próximas ausências (até ${br(body.ate)})`,
          list(body.proximas, (item) => [el('strong', {}, [item.nome]), ` — ${item.tipo}, ${period(item)}`]),
          'Nenhuma ausência aprovada nos próximos dias.',
        ),
        card(
          'Pedidos de ausência na fila',
          list(body.naFila, (item) => [el('strong', {}, [item.nome]), ` — ${item.tipo}, ${period(item)}`]),
          'Nenhum pedido esperando aprovação.',
        ),
        card(
          'Desligamentos',
          list(body.desligamentos, (item) => [el('strong', {}, [item.nome]), ` — ${item.dia ? br(item.dia) : 'data não registrada'}`]),
          'Nenhum desligamento na hierarquia.',
        ),
        card(
          'Vagas',
          [
            el('p', { class: 'pf-field-hint' }, [
              'O quadro de vagas aprovado ainda não está no PeopleFlow. As vagas aparecem aqui quando as posições aprovadas forem cadastradas.',
            ]),
          ],
          '',
        ),
        card(
          'Centros de custo',
          list(body.centros, (item) => [
            el('strong', {}, [item.codigo]),
            ` — ${item.direto ? 'seu' : `abaixo (nível ${item.nivel})`}, ${item.pessoas} pessoa(s)`,
          ]),
          '',
        ),
      ]),
    );
  });
  return [el('h1', {}, ['Painel do gestor']), holder];
}
