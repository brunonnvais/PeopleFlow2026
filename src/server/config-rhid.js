// Onda 2 / B2b (D28 = ControlID/RHiD): variáveis da leitura do RHiD, no padrão do P2P (AK-4). Arquivo à parte para não
// misturar com a configuração geral enquanto o P2P (feature/p2p-adaptador) também mexe em config.js.
// Sem PF_RHID_SOURCE (ou "nenhuma"), desligada — o padrão em todos os ambientes. "simulador" (fictício) só fora de produção.
// "api" exige endereço, e-mail e senha de um operador; a senha fica SÓ no .env (nunca no Git, no log, na tela ou na trilha).
// As mensagens dizem a variável, nunca o valor. [DECISÃO TÉCNICA DE SEGURANÇA]
// Esta etapa só valida as variáveis: nada da composição lê o RHiD ainda (vem com o B5, depois da P-151 e da credencial própria).

/** @returns {null | Readonly<{ source: 'simulador'|'api', baseUrl: string|null, email: string|null, password: string|null, domain: string|null }>} */
export function parseRhid(environment, env) {
  const source = (env.PF_RHID_SOURCE ?? '').trim().toLowerCase();
  if (source === '' || source === 'nenhuma') return null;
  const local = environment === 'development' || environment === 'test';
  if (source === 'simulador') {
    if (environment === 'production') throw new Error('PF_RHID_SOURCE=simulador não é permitido em produção (dados fictícios).');
    return Object.freeze({ source, baseUrl: null, email: null, password: null, domain: null });
  }

  if (source !== 'api') throw new Error('PF_RHID_SOURCE inválida: use api, simulador, nenhuma ou deixe vazia.');
  let url;
  try {
    url = new URL((env.PF_RHID_URL ?? '').trim());
  } catch {
    throw new Error('PF_RHID_URL ausente ou inválida (o endereço base da API, ex.: terminando em /v2/api.svc).');
  }

  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('PF_RHID_URL precisa ser https://.');
  if (url.username !== '' || url.password !== '' || url.search !== '') {
    throw new Error('PF_RHID_URL não pode ter usuário, senha nem parâmetros: a credencial vai em PF_RHID_EMAIL e PF_RHID_SENHA.');
  }

  const email = (env.PF_RHID_EMAIL ?? '').trim();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email))
    throw new Error('Com PF_RHID_SOURCE=api, preencha PF_RHID_EMAIL (o e-mail do operador de integração).');
  const password = env.PF_RHID_SENHA ?? '';
  if (password === '') throw new Error('Com PF_RHID_SOURCE=api, preencha PF_RHID_SENHA.');
  if (password.length > 256 || /[\p{Cc}]/u.test(password))
    throw new Error('PF_RHID_SENHA inválida: até 256 caracteres, sem caracteres de controle.');
  const domain = (env.PF_RHID_DOMINIO ?? '').trim();
  if (domain !== '' && !/^[\x21-\x7e]{1,100}$/.test(domain)) throw new Error('PF_RHID_DOMINIO inválido: sem espaços, até 100 caracteres.');
  const baseUrl = `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  return Object.freeze({ source, baseUrl, email, password, domain: domain === '' ? null : domain });
}
