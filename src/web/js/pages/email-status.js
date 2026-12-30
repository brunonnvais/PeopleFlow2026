// NSI-364 (pedido do Tadeu, 28/12; "igual ao Cadence") — "E-mails enviados": os últimos e-mails do PeopleFlow (senha provisória,
// esqueci a senha, aviso de pendência da Central), para quem foram, quando e se saíram. Sem o texto do e-mail. Quem vê:
// "Situação dos e-mails × ver" (no seed, RH e ADMIN). O servidor confere de novo (403).
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { requestJson } from '../api.js';
import { emailStatusTable } from '../components/email-status.js';

export function emailStatusPage() {
  const body = el('div', {}, [stateView('loading', 'Carregando os e-mails…')]);
  requestJson('GET', '/api/emails').then(({ status, body: data }) => {
    if (status === 403) {
      body.replaceChildren(stateView('denied', 'Você não tem permissão para ver os e-mails enviados.'));
      return;
    }
    if (status !== 200) {
      body.replaceChildren(stateView('error', 'Não foi possível carregar os e-mails. Tente de novo.'));
      return;
    }
    if (data.disponivel !== true) {
      body.replaceChildren(
        stateView(
          'empty',
          'O envio de e-mail não está ligado neste ambiente: o PeopleFlow não envia e-mail (o acesso é entregue em mãos).',
        ),
      );
      return;
    }
    const children = [];
    if (data.naoSairam > 0) {
      children.push(
        el('p', { class: 'pf-note', role: 'status' }, [
          data.naoSairam === 1 ? '1 e-mail não saiu (marcado na lista). ' : `${data.naoSairam} e-mails não saíram (marcados na lista). `,
          'O sistema tenta de novo até 5 vezes. Se "Falhou", confira o endereço com o TI: o acesso pode ser reenviado pela tela Usuários e o aviso da Central continua na tela Aprovações.',
        ]),
      );
    }
    children.push(emailStatusTable(data.itens));
    body.replaceChildren(...children);
  });
  return [
    el('h1', {}, ['E-mails enviados']),
    el('p', { class: 'pf-muted' }, [
      'Os últimos 50 e-mails do PeopleFlow (senha provisória, esqueci a senha e aviso de pendência na Central), sem o texto do e-mail.',
    ]),
    body,
  ];
}
