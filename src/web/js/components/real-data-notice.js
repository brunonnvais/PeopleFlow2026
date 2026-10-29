// 1.1-E (AA-Q2) — Primeira frase do aviso fixo da importação e da checagem do eSocial: com o registro LGPD incompleto,
// "Somente arquivos fictícios"; completo, que dado real é aceito e por quais origens. Quem decide é o servidor (o envio com
// dado real continua conferido lá); a tela só lê GET …/origens. Enquanto carrega ou se a leitura falhar, vale o aviso
// restritivo (nunca diz que dado real é aceito sem o servidor confirmar).
import { el } from '../dom.js';
import { requestJson } from '../api.js';

const RESTRICTED = {
  strong: 'Somente arquivos fictícios: ',
  text: 'até o registro LGPD estar completo, nenhum arquivo com dados reais pode ser enviado. ',
};

/**
 * @param {string} endpoint ex.: '/api/importacoes/origens'
 * @param {(string|Node)[]} rest o restante do aviso (formato, regras), igual nos dois casos
 * @returns {HTMLElement}
 */
export function realDataNotice(endpoint, rest) {
  const strong = el('strong', {}, [RESTRICTED.strong]);
  const lead = el('span', { 'data-dado-real': 'verificando' }, [RESTRICTED.text]);
  const node = el('div', { class: 'pf-d10', role: 'note' }, [strong, lead, ...rest]);
  requestJson('GET', endpoint).then(({ status, body }) => {
    if (status !== 200 || body?.dadoRealAceito !== true) {
      lead.dataset.dadoReal = 'recusado';
      return;
    }

    // 1.1-F2: só as origens aceitas agora (a do relatório convertido por IA exige também o tratamento "Carga inicial por IA")
    const real = (body.origens ?? []).filter((origin) => origin.dadoReal);
    const origins = real.filter((origin) => origin.aceita !== false).map((origin) => origin.rotulo);
    const blocked = real
      .filter((origin) => origin.aceita === false)
      .map((origin) => `${origin.rotulo} (falta ${(origin.falta ?? []).join('; ') || 'o registro do tratamento dela'})`);
    strong.textContent = 'Dados reais aceitos: ';
    lead.textContent = `o registro LGPD está completo. Origens com dados reais: ${origins.join(', ')}. ${
      blocked.length > 0 ? `Ainda não: ${blocked.join(', ')}. ` : ''
    }Marque a origem certa do arquivo. `;
    lead.dataset.dadoReal = 'aceito';
  });
  return node;
}
