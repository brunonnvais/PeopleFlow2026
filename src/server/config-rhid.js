// Onda 2 / B2b (D28 = ControlID/RHiD): variáveis da leitura do RHiD, no padrão do P2P (AK-4). Arquivo à parte para não
// misturar com a configuração geral enquanto o P2P (feature/p2p-adaptador) também mexe em config.js.
// Sem PF_RHID_SOURCE (ou "nenhuma"), desligada — o padrão em todos os ambientes. "simulador" (fictício) só fora de produção.
// "api" exige endereço, e-mail e senha de um operador; a senha fica SÓ no .env (nunca no Git, no log, na tela ou na trilha).
// As mensagens dizem a variável, nunca o valor. [DECISÃO TÉCNICA DE SEGURANÇA]
// NSI-12 (16/12): a composição lê o RHiD (leitura agendada a cada PF_RHID_INTERVALO_MINUTOS e o "Ler agora"); dado real só com o
// tratamento "Registro de ponto" confirmado no registro LGPD (P-151). [ASSUNÇÃO TÉCNICA TEMPORÁRIA] os valores padrão abaixo.

export const RHID_DEFAULTS = Object.freeze({ intervalMinutes: 30, initialDays: 7 });

function boundedInteger(value, name, min, max, fallback) {
  if (value === undefined || String(value).trim() === '') return fallback;
  const number = Number(String(value).trim());
  if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${name} deve ser um número inteiro de ${min} a ${max}.`);
  return number;
}

/** @returns {null | Readonly<{ source: 'simulador'|'api', baseUrl: string|null, email: string|null, password: string|null, domain: string|null, intervalMinutes: number, initialDays: number }>} */
export function parseRhid(environment, env) {
  const source = (env.PF_RHID_SOURCE ?? '').trim().toLowerCase();
  if (source === '' || source === 'nenhuma') return null;
  const local = environment === 'development' || environment === 'test';
  const intervalMinutes = boundedInteger(
    env.PF_RHID_INTERVALO_MINUTOS,
    'PF_RHID_INTERVALO_MINUTOS',
    5,
    1440,
    RHID_DEFAULTS.intervalMinutes,
  );
  const initialDays = boundedInteger(env.PF_RHID_DIAS_INICIAIS, 'PF_RHID_DIAS_INICIAIS', 1, 90, RHID_DEFAULTS.initialDays);
  if (source === 'simulador') {
    if (environment === 'production') throw new Error('PF_RHID_SOURCE=simulador não é permitido em produção (dados fictícios).');
    return Object.freeze({ source, baseUrl: null, email: null, password: null, domain: null, intervalMinutes, initialDays });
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
  return Object.freeze({ source, baseUrl, email, password, domain: domain === '' ? null : domain, intervalMinutes, initialDays });
}
