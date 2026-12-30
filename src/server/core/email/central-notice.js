// NSI-364 (pedido do Tadeu, 28/12; "igual ao Cadence") — aviso por e-mail de pendência na Central de Interações (a fila de
// aprovações, D40). Vai a quem pode decidir a etapa que acabou de ficar pendente (e a quem recebeu uma pergunta). Passa pela
// MESMA caixa de saída dos e-mails de acesso: a entrega, as 5 tentativas, a trava de um entregador por e-mail (pendente →
// enviando) e a regra do destinatário (E-SEC-1) são as de sempre.
//
// [DECISÃO TÉCNICA DE SEGURANÇA] o texto não leva nada do pedido além do tipo da etapa: nem nome, nem centro de custo, nem
// valor — o e-mail sai da empresa e fica na caixa de quem recebe. Quem quiser ver, entra no PeopleFlow (com o login dele).
// Só para login que é um e-mail (isMailbox): os usuários fictícios dos testes ("admin.ficticio") não recebem nada.
// Nunca derruba o caso de uso: o aviso é gravado DEPOIS da decisão confirmada e uma falha vai só para o log.
import { isMailbox } from './mailbox.js';

export const CENTRAL_NOTICE_KIND = 'aviso-central';
export const CENTRAL_NOTICE_SUBJECT = 'PeopleFlow: há uma pendência para você na Central de Interações';
export const AUTOMATIC_FOOTER = 'Este e-mail é automático: não responda.';

/**
 * @param {{ emailSender: { send(message: { to: string, kind: string, subject: string, text: string }): Promise<void> }|null,
 *           appOrigin: string, logger?: object }} deps
 */
export function createCentralNotifier({ emailSender, appOrigin, logger = { warn() {}, error() {} } }) {
  const link = `${appOrigin}/aprovacoes`;

  /**
   * @param {string[]} recipients logins de quem deve receber (repetidos e não-e-mails são descartados)
   * @param {string} reason a frase do motivo, sem dado do pedido
   */
  async function notify(recipients, reason) {
    if (!emailSender) return 0;
    const unique = [...new Set(recipients.filter((login) => isMailbox(login)).map((login) => login.trim()))];
    let sent = 0;
    for (const to of unique) {
      try {
        await emailSender.send({
          to,
          kind: CENTRAL_NOTICE_KIND,
          subject: CENTRAL_NOTICE_SUBJECT,
          text: ['Olá.', '', reason, '', `Para ver e decidir, entre no PeopleFlow: ${link}`, '', AUTOMATIC_FOOTER].join('\n'),
        });
        sent += 1;
      } catch (error) {
        // sem o endereço no log (E-SEC-1): só que falhou
        logger.error('E-mail: falha ao gravar o aviso de pendência da Central.', { error });
      }
    }

    return sent;
  }

  return Object.freeze({
    /** Uma etapa ficou pendente (pedido novo, etapa seguinte, volta de etapa ou escalonamento). */
    stepPending: ({ recipients, stepLabel }) =>
      notify(recipients, `Há um pedido aguardando a sua decisão na Central de Interações (etapa: ${stepLabel}).`),
    /** Alguém fez uma pergunta a esta pessoa num pedido da Central. */
    questionAsked: ({ recipient }) => notify([recipient], 'Fizeram uma pergunta para você num pedido da Central de Interações.'),
    /** Falha ao montar a lista de quem recebe (a decisão já foi gravada): só o log. */
    reportError(error) {
      logger.error('E-mail: falha ao preparar o aviso de pendência da Central.', { error });
    },
  });
}
