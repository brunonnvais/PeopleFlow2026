// Configuração por ambiente, só por variáveis de ambiente (nenhum segredo no repositório).
// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] formato das variáveis até o padrão da casa (docs/padrao-imobgest-pendente.md).
import { assertDatabaseMatchesEnvironment } from './db-guard.js';
import { isMailbox } from './core/email/mailbox.js';
import { MIN_SCRAMBLE_KEY_LENGTH } from './core/lgpd/scrambler.js';
import { parseRhid } from './config-rhid.js';

const ENVIRONMENTS = new Set(['development', 'test', 'homologacao', 'production']);
/** b10: versão em uso (a tag aprovada), mostrada na faixa da homologação. Só caracteres de nome de tag. */
const VERSION = /^[A-Za-z0-9._/-]{1,80}$/;

/**
 * Lê e valida a configuração. Falha cedo, sem expor valores secretos na mensagem.
 * @param {Record<string, string | undefined>} env
 */
export function loadConfig(env = process.env) {
  // [DECISÃO TÉCNICA DE SEGURANÇA] PF_ENV é obrigatório, sem padrão: um servidor implantado sem a variável não pode cair em
  // "development" (que, por exemplo, aceitaria o portão D10 que aplica direto). Falha fechada.
  const environment = env.PF_ENV;
  if (!ENVIRONMENTS.has(environment)) {
    throw new Error(`PF_ENV ausente ou inválido: use development, test, homologacao ou production.`);
  }

  const port = parsePort(env.PF_HTTP_PORT ?? '5080', 'PF_HTTP_PORT');
  // 1.1-A11: endereço em que o servidor escuta. Padrão: só a própria máquina. No pacote Docker do TI é 0.0.0.0 DENTRO da rede
  // interna do Docker (a porta do app não é publicada; só o proxy HTTPS 8443 fica visível). Só IPv4 literal.
  const bindHost = env.PF_BIND_HOST ?? '127.0.0.1';
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(bindHost)) throw new Error('PF_BIND_HOST deve ser um endereço IPv4 (ex.: 127.0.0.1).');
  const database = Object.freeze({
    host: env.PF_DB_HOST ?? '127.0.0.1',
    port: parsePort(env.PF_DB_PORT ?? '3310', 'PF_DB_PORT'),
    name: env.PF_DB_NAME ?? '',
    user: env.PF_DB_USER ?? '',
    // A senha nunca tem valor padrão nem aparece em mensagens de erro ou logs.
    password: env.PF_DB_PASSWORD ?? '',
  });

  assertDatabaseMatchesEnvironment(environment, database.name);

  // Login próprio (F-01/F-03): segredo de assinatura do JWT só por variável de ambiente. Opcional aqui (ferramentas
  // como db:migrate não precisam dele); o servidor exige (index.js). Nunca aparece em mensagem de erro.
  const jwtSecret = env.PF_JWT_SECRET ?? null;
  if (jwtSecret !== null && jwtSecret.length < 32) {
    throw new Error('PF_JWT_SECRET deve ter pelo menos 32 caracteres.');
  }

  // Origem pública (ex.: https://peopleflow.exemplo): com ela, a proteção CSRF compara a origem completa.
  const publicOrigin = env.PF_PUBLIC_ORIGIN ? parseOrigin(env.PF_PUBLIC_ORIGIN) : null;
  // b10: a homologação roda atrás do proxy HTTPS da rede interna — o endereço público é obrigatório e precisa ser https.
  if (environment === 'homologacao' && !publicOrigin?.startsWith('https://')) {
    throw new Error('Homologação exige PF_PUBLIC_ORIGIN com https:// (o endereço do proxy na rede interna).');
  }

  const version = env.PF_VERSION && VERSION.test(env.PF_VERSION) ? env.PF_VERSION : null;
  // De quem aceitar X-Forwarded-For (IP real do cliente atrás do Nginx). Padrão: só do próprio servidor (loopback).
  const trustProxy = env.PF_TRUST_PROXY || 'loopback';

  const auth = Object.freeze({ jwtSecret, sessionMinutes: 30, maxSessionHours: 10, publicOrigin });
  const costCenterSource = parseCostCenterSource(environment, env.PF_CC_SOURCE, env);
  const vertice = costCenterSource === 'vertice' ? parseVertice(environment, env) : null;
  const orgChartSource = parseOrgChartSource(environment, env.PF_ORG_SOURCE);
  const scrambleKey = parseScrambleKey(environment, env.PF_SCRAMBLE_KEY);
  const scrambleRealData = parseScrambleRealData(environment, env.PF_EMBARALHAR_DADO_REAL);
  const maskSalary = parseMaskSalary(environment, env.PF_MASCARAR_SALARIO, { scrambleKey, scrambleRealData });
  const { smtp, graph } = parseEmailMode(environment, env); // NSI-364: smtp | graph
  const costKey = parseCostKey(environment, env.PF_COST_KEY);
  const costMaxUploadBytes = parseCostMaxUpload(env.PF_COST_MAX_UPLOAD_MB);
  const ipLimits = parseIpLimits(env);
  const rhid = parseRhid(environment, env); // Onda 2 / B2b
  const p2p = parseP2p(environment, env);
  const timeJustificationValidator = parseTimeJustificationValidator(env.PF_PONTO_JUSTIFICATIVA_RH);
  return Object.freeze({
    environment,
    port,
    bindHost,
    database,
    auth,
    trustProxy,
    version,
    costCenterSource,
    vertice,
    orgChartSource,
    scrambleKey,
    scrambleRealData,
    maskSalary,
    smtp,
    graph,
    costKey,
    costMaxUploadBytes,
    ipLimits,
    rhid,
    p2p,
    timeJustificationValidator,
  });
}

/**
 * AM-12 [PROPOSTA — BRUNO DECIDE] (15/12): a v2.4 §9.1 diz "Justificativa de ponto: Gestor direto justifica → RH valida"; hoje a
 * justificativa das ocorrências do ponto vai ao DP. PF_PONTO_JUSTIFICATIVA_RH=sim troca o validador para o RH; sem a variável
 * (ou "nao"), continua o DP. Desligada em todos os ambientes até a decisão. Pedidos já na fila mantêm a etapa com que entraram.
 */
function parseTimeJustificationValidator(value) {
  const choice = (value ?? '').trim().toLowerCase();
  if (choice === '' || choice === 'nao' || choice === 'não') return 'dp';
  if (choice === 'sim') return 'hr';
  throw new Error('PF_PONTO_JUSTIFICATIVA_RH deve ser sim ou nao (ou não).');
}

/**
 * AK-4 (Bruno, 26/11): leitura dos eventos de acesso do P2P (API v1, D27). Sem PF_P2P_SOURCE (ou 'nenhuma'), desligada — é o
 * padrão em todos os ambientes: a API lê a unidade 27 de PRODUÇÃO (dados reais, AK-1) e só pode ser ligada depois de o
 * encarregado aprovar o tratamento pela tela (AK-6). 'simulador' (dados fictícios) só fora de produção. 'api' exige o endereço,
 * a chave e a unidade; a mensagem diz a variável, nunca o valor. [DECISÃO TÉCNICA DE SEGURANÇA]
 * Esta etapa só valida as variáveis: nada da composição lê o P2P ainda (o resto vem depois do aceite da Onda 1).
 */
export const P2P_DEFAULTS = Object.freeze({ intervalMinutes: 10, initialDays: 7 });
function parseP2p(environment, env) {
  const source = (env.PF_P2P_SOURCE ?? '').trim().toLowerCase();
  if (source === '' || source === 'nenhuma') return null;
  const local = environment === 'development' || environment === 'test';
  const intervalMinutes = boundedInteger(env.PF_P2P_INTERVALO_MINUTOS, 'PF_P2P_INTERVALO_MINUTOS', 1, 1440, P2P_DEFAULTS.intervalMinutes);
  const initialDays = boundedInteger(env.PF_P2P_DIAS_INICIAIS, 'PF_P2P_DIAS_INICIAIS', 1, 7, P2P_DEFAULTS.initialDays);
  if (source === 'simulador') {
    if (environment === 'production') throw new Error('PF_P2P_SOURCE=simulador não é permitido em produção (dados fictícios).');
    return Object.freeze({ source, baseUrl: null, token: null, unitId: null, intervalMinutes, initialDays });
  }

  if (source !== 'api') throw new Error('PF_P2P_SOURCE inválida: use api, simulador, nenhuma ou deixe vazia.');
  let url;
  try {
    url = new URL((env.PF_P2P_URL ?? '').trim());
  } catch {
    throw new Error('PF_P2P_URL ausente ou inválida (o endereço base da API, terminando em /v1).');
  }

  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('PF_P2P_URL precisa ser https://.');
  if (url.username !== '' || url.password !== '' || url.search !== '') {
    throw new Error('PF_P2P_URL não pode ter usuário, senha nem parâmetros: a chave vai só em PF_P2P_TOKEN.');
  }

  const token = (env.PF_P2P_TOKEN ?? '').trim();
  if (token === '') throw new Error('Com PF_P2P_SOURCE=api, preencha PF_P2P_TOKEN.');
  if (!/^[\x21-\x7e]{1,4096}$/.test(token)) {
    throw new Error('PF_P2P_TOKEN inválida: sem espaços nem caracteres especiais de controle, até 4.096 caracteres.');
  }

  const unitId = (env.PF_P2P_UNIDADE ?? '').trim();
  if (!/^\d{1,20}$/.test(unitId)) throw new Error('PF_P2P_UNIDADE ausente ou inválida (só números, ex.: o código da unidade).');
  const baseUrl = `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  return Object.freeze({ source, baseUrl, token, unitId, intervalMinutes, initialDays });
}

function boundedInteger(value, name, min, max, fallback) {
  if (value === undefined || String(value).trim() === '') return fallback;
  const number = Number(String(value).trim());
  if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${name} deve ser um número inteiro de ${min} a ${max}.`);
  return number;
}

/**
 * 1.2-esocial-custo (AA-18): chave que cifra em repouso os valores individuais do custo de pessoal quando NÃO são mascarados
 * (AA-17). Na homologação e em produção vem do volume de segredos do pacote do TI ("cost_key"); sem ela, o servidor sobe, mas a
 * importação do custo é recusada (falha fechada: nada é gravado sem a cifra). Em desenvolvimento e teste, sem ela, vale uma
 * chave fixa só desses ambientes (dados fictícios). [DECISÃO TÉCNICA DE SEGURANÇA]
 */
export const DEV_COST_KEY = 'chave-do-custo-so-para-desenvolvimento-e-teste';
function parseCostKey(environment, value) {
  if (value === undefined || value === '') {
    return environment === 'homologacao' || environment === 'production' ? null : DEV_COST_KEY;
  }

  if (value.length < 32) throw new Error('PF_COST_KEY deve ter pelo menos 32 caracteres.');
  return value;
}

/** 1.2-esocial-custo: limite do envio do pacote do eSocial (MB), configurável; padrão 250 MB, máximo 1.024 MB. */
function parseCostMaxUpload(value) {
  if (value === undefined || value === '') return 250 * 1024 * 1024;
  if (!/^\d{1,4}$/.test(value) || Number(value) < 1 || Number(value) > 1024) {
    throw new Error('PF_COST_MAX_UPLOAD_MB deve ser um número de 1 a 1024.');
  }

  return Number(value) * 1024 * 1024;
}

/**
 * 1.2.2 (revisão de 07/11, item 1.1): limites por IP (janela de 15 min), configuráveis; 0 desliga. [DECISÃO TÉCNICA DE
 * SEGURANÇA] Só valem quando o IP que chega ao app é o do cliente. No Docker Desktop todo acesso chega com o mesmo IP
 * interno: aí o limite por IP trava todo mundo de uma vez e deve ser desligado (0). Por conta, a espera progressiva vale
 * sempre (não depende do IP).
 * - PF_LIMITE_IP_LOGIN: tentativas de login sem sucesso, de qualquer conta (padrão 30);
 * - PF_LIMITE_IP_ESQUECI_SENHA: pedidos de "Esqueci a senha" (padrão 20; era 5 — 5 por e-mail continua à parte);
 * - PF_LIMITE_IP_LINK: aberturas e envios do link de redefinição (padrão 10).
 */
export const IP_LIMIT_DEFAULTS = Object.freeze({ login: 30, forgotPassword: 20, resetLink: 10 });

function parseIpLimits(env) {
  const read = (name, fallback) => {
    const value = env[name];
    if (value === undefined || value === '') return fallback;
    if (!/^\d{1,5}$/.test(value)) throw new Error(`${name} deve ser um número inteiro de 0 a 99999 (0 desliga o limite por IP).`);
    return Number(value);
  };

  return Object.freeze({
    login: read('PF_LIMITE_IP_LOGIN', IP_LIMIT_DEFAULTS.login),
    forgotPassword: read('PF_LIMITE_IP_ESQUECI_SENHA', IP_LIMIT_DEFAULTS.forgotPassword),
    resetLink: read('PF_LIMITE_IP_LINK', IP_LIMIT_DEFAULTS.resetLink),
  });
}

const SMTP_SECURITY = Object.freeze(['tls', 'starttls', 'none']);

/**
 * 1.1-A7 (D53): SMTP do TI pelas variáveis de ambiente (A7-1). Sem PF_SMTP_HOST, não há envio real (desenvolvimento e teste
 * usam a caixa de saída; homologação e produção respondem 503 até o TI). Incompleta ou inválida: o servidor não sobe, e a
 * mensagem diz a variável, nunca o valor da senha. "none" (sem cifra) só fora da homologação e da produção.
 * [DECISÃO TÉCNICA DE SEGURANÇA]
 */
function parseSmtp(environment, env) {
  const host = (env.PF_SMTP_HOST ?? '').trim();
  if (host === '') return null;
  const security = (env.PF_SMTP_SECURITY ?? '').trim().toLowerCase();
  if (!SMTP_SECURITY.includes(security)) throw new Error('PF_SMTP_SECURITY deve ser tls, starttls ou none.');
  if (security === 'none' && (environment === 'homologacao' || environment === 'production')) {
    throw new Error('PF_SMTP_SECURITY=none (sem cifra) não é permitido na homologação nem em produção: use tls ou starttls.');
  }

  const port = parsePort(env.PF_SMTP_PORT ?? '', 'PF_SMTP_PORT');
  const user = (env.PF_SMTP_USER ?? '').trim() || null;
  const password = env.PF_SMTP_PASSWORD ?? '';
  if ((user === null) !== (password === '')) throw new Error('PF_SMTP_USER e PF_SMTP_PASSWORD vão juntos (os dois ou nenhum).');
  const from = (env.PF_SMTP_FROM ?? '').trim();
  const address = '[^\\s@<>,"]+@[^\\s@<>,"]+\\.[^\\s@<>,"]+';
  if (!new RegExp(`^(?:[^<>,"@]+ <${address}>|${address})$`).test(from)) {
    throw new Error('PF_SMTP_FROM deve ser o remetente (ex.: PeopleFlow <peopleflow@empresa.com.br>).');
  }

  // NSI-364 (como no Cadence, DEPLOY.md): no Microsoft 365 o remetente tem de ser a MESMA caixa do usuário que autentica; senão
  // todo envio volta com SendAsDenied e só se descobre na tela de e-mails. Melhor o servidor não subir, dizendo o que fazer.
  if (user && /(^|\.)office365\.com$/i.test(host)) {
    const fromAddress = (/<([^>]+)>$/.exec(from)?.[1] ?? from).toLowerCase();
    if (fromAddress !== user.toLowerCase()) {
      throw new Error(
        'Microsoft 365: o endereço de PF_SMTP_FROM deve ser a mesma caixa de PF_SMTP_USER (senão o envio é recusado com SendAsDenied).',
      );
    }
  }

  // Como o Cadence (D-307, 29/12): servidor de e-mail do Grupo, com certificado vencido/autoassinado e só DH de 1024 bits.
  // PF_SMTP_CERT_SHA256 troca a validação comum do certificado pela impressão digital, conferida DEPOIS de cifrar e ANTES de
  // mandar a senha. PF_SMTP_TLS_LEGADO aceita a cifra antiga e só vale com o certificado fixado. [DECISÃO TÉCNICA DE SEGURANÇA]
  const rawCert = (env.PF_SMTP_CERT_SHA256 ?? '').trim();
  const certSha256 = normalizeFingerprint(rawCert);
  if (rawCert !== '' && certSha256 === '') {
    throw new Error('PF_SMTP_CERT_SHA256 deve ser a impressão digital SHA-256 do certificado (64 caracteres hexadecimais).');
  }
  const tlsLegacy = parseYesNo(env.PF_SMTP_TLS_LEGADO, 'PF_SMTP_TLS_LEGADO');
  if (tlsLegacy && certSha256 === '') throw new Error('PF_SMTP_TLS_LEGADO só vale junto com o certificado fixado (PF_SMTP_CERT_SHA256).');
  if (certSha256 !== '' && security !== 'starttls') {
    throw new Error('Com o certificado fixado (PF_SMTP_CERT_SHA256), use PF_SMTP_SECURITY=starttls (porta 587).');
  }
  const replyTo = (env.PF_SMTP_REPLY_TO ?? '').trim().toLowerCase() || null;
  if (replyTo !== null && !isMailbox(replyTo)) throw new Error('PF_SMTP_REPLY_TO deve ser um e-mail (para onde vão as respostas).');

  return Object.freeze({
    host,
    port,
    security,
    user,
    password: user ? password : null,
    from,
    certSha256: certSha256 || null,
    tlsLegacy,
    replyTo,
  });
}

/** "5d:3c:..." → "5D3C..." (64 hexadecimais), ou "" se não for uma impressão digital SHA-256. */
export function normalizeFingerprint(value) {
  const hex = (value ?? '').replace(/[\s:]/g, '').toUpperCase();
  return /^[0-9A-F]{64}$/.test(hex) ? hex : '';
}

function parseYesNo(value, name) {
  const choice = (value ?? '').trim().toLowerCase();
  if (choice === '' || choice === 'nao' || choice === 'não' || choice === 'false') return false;
  if (choice === 'sim' || choice === 'true') return true;
  throw new Error(`${name} deve ser sim ou nao.`);
}

const EMAIL_MODES = Object.freeze(['smtp', 'graph']);
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TENANT_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/**
 * NSI-364 (Bruno, 28/12): forma de envio, PF_EMAIL_MODO = smtp (padrão; o de sempre, PF_SMTP_*) ou graph (API do Microsoft 365,
 * PF_GRAPH_*). Um modo por vez: no graph, PF_SMTP_* ficam vazios. Inválida ou incompleta: o servidor não sobe, e a mensagem diz
 * a variável, nunca o valor do segredo. [DECISÃO TÉCNICA DE SEGURANÇA]
 */
function parseEmailMode(environment, env) {
  const mode = (env.PF_EMAIL_MODO ?? '').trim().toLowerCase() || 'smtp';
  if (!EMAIL_MODES.includes(mode)) throw new Error('PF_EMAIL_MODO deve ser smtp ou graph.');
  if (mode === 'smtp') return { smtp: parseSmtp(environment, env), graph: null };
  if ((env.PF_SMTP_HOST ?? '').trim() !== '') {
    throw new Error('PF_EMAIL_MODO=graph: deixe PF_SMTP_* vazios (um modo de envio por vez).');
  }

  return { smtp: null, graph: parseGraph(env) };
}

/** NSI-364: Graph com autenticação de aplicativo — tenant, client id, segredo e a caixa que envia (a única liberada). */
function parseGraph(env) {
  const tenantId = (env.PF_GRAPH_TENANT_ID ?? '').trim();
  const clientId = (env.PF_GRAPH_CLIENT_ID ?? '').trim();
  const clientSecret = env.PF_GRAPH_CLIENT_SECRET ?? '';
  const mailbox = (env.PF_GRAPH_REMETENTE ?? '').trim().toLowerCase();
  if (!GUID.test(tenantId) && !TENANT_DOMAIN.test(tenantId)) {
    throw new Error('PF_GRAPH_TENANT_ID deve ser o ID do locatário (GUID) ou o domínio dele.');
  }
  if (!GUID.test(clientId)) throw new Error('PF_GRAPH_CLIENT_ID deve ser o ID do aplicativo (GUID) registrado no Entra ID.');
  if (clientSecret.trim() === '' || clientSecret.length > 1024) throw new Error('PF_GRAPH_CLIENT_SECRET ausente ou inválido.');
  if (!isMailbox(mailbox)) throw new Error('PF_GRAPH_REMETENTE deve ser o e-mail da caixa que envia (ex.: peopleflow@empresa.com.br).');
  return Object.freeze({ tenantId, clientId, clientSecret, mailbox });
}

/**
 * 1.1-A5 (P-112, Q-T3): chave do embaralhamento irreversível do CPF e do salário nas cargas e checagens com dado real.
 * Só fora de produção (em produção não se embaralha: a variável é recusada). Nunca aparece em mensagem nem em log.
 * [DECISÃO TÉCNICA DE SEGURANÇA]
 */
function parseScrambleKey(environment, value) {
  if (value === undefined || value === '') return null;
  if (environment === 'production') throw new Error('PF_SCRAMBLE_KEY não é permitida em produção (lá os dados não são embaralhados).');
  if (value.length < MIN_SCRAMBLE_KEY_LENGTH) throw new Error(`PF_SCRAMBLE_KEY deve ter pelo menos ${MIN_SCRAMBLE_KEY_LENGTH} caracteres.`);
  return value;
}

/**
 * 1.1-E (AA-2): dado real fora de produção entra embaralhado (P-112), a não ser que a configuração diga "nao" — decisão do
 * Tadeu para a homologação (CPF e salário reais). Padrão: embaralha. Em produção não se embaralha, e "nao" é recusado (não
 * se aplica). Valor inválido: o servidor não sobe. [DECISÃO TÉCNICA DE SEGURANÇA]
 */
function parseScrambleRealData(environment, value) {
  // "não" com acento também vale (escrita natural em pt-BR)
  const choice = (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (choice === '' || choice === 'sim') return true;
  if (choice !== 'nao') throw new Error('PF_EMBARALHAR_DADO_REAL deve ser sim ou nao (ou não).');
  if (environment === 'production') {
    throw new Error('PF_EMBARALHAR_DADO_REAL=nao não se aplica a produção (lá os dados não são embaralhados): retire a variável.');
  }

  return false;
}

/**
 * 1.1-mascara-salario (AA-17, Bruno, 10/11): "sim" = na carga, o salário do arquivo é trocado pelo valor mascarado na
 * leitura (CPF e nome reais). Só na homologação, só com PF_EMBARALHAR_DADO_REAL=nao (sem o "nao", CPF e salário já são
 * embaralhados) e só com a chave do embaralhamento no servidor (sem ela, o salário real entraria). Qualquer outra
 * combinação: o servidor não sobe. Padrão: desligado. [DECISÃO TÉCNICA DE SEGURANÇA]
 */
function parseMaskSalary(environment, value, { scrambleKey, scrambleRealData }) {
  const choice = (value ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (choice === '' || choice === 'nao') return false;
  if (choice !== 'sim') throw new Error('PF_MASCARAR_SALARIO deve ser sim ou nao (ou não).');
  if (environment !== 'homologacao') {
    throw new Error('PF_MASCARAR_SALARIO=sim só vale na homologação (em produção o salário nunca é mascarado): retire a variável.');
  }
  if (scrambleRealData !== false) {
    throw new Error('PF_MASCARAR_SALARIO=sim exige PF_EMBARALHAR_DADO_REAL=nao (sem o "nao", CPF e salário já são embaralhados).');
  }
  if (!scrambleKey) {
    throw new Error('PF_MASCARAR_SALARIO=sim exige a chave do embaralhamento no servidor (sem ela, o salário real entraria).');
  }

  return true;
}

/**
 * 1.1-A (03; 7.1): de onde vem a cópia dos centros de custo. 'simulador' (dados fictícios) é o padrão em desenvolvimento e
 * teste; na homologação só se configurado; em produção é recusado. Sem origem (vazio ou 'nenhuma'), a sincronização fica
 * desligada. O Vértice real entra com o endpoint e a credencial (CC4). [DECISÃO TÉCNICA DE SEGURANÇA]
 */
function parseCostCenterSource(environment, value, env = {}) {
  // 1.1-B2: com o endereço do Vértice preenchido (o pacote do TI leva as linhas PF_VERTICE_*), a origem é o Vértice
  // vazia explícita = sem origem (como antes), salvo com o Vértice preenchido; ausente = padrão do ambiente. Revisão: em
  // desenvolvimento e teste o Vértice só com PF_CC_SOURCE=vertice explícito (um PF_VERTICE_URL esquecido não liga o real)
  const local = environment === 'development' || environment === 'test';
  const implicit = !local && (env.PF_VERTICE_URL ?? '').trim() !== '' ? 'vertice' : null;
  const devDefault = local ? 'simulador' : null;
  const source = value === undefined ? (implicit ?? devDefault) : value === '' ? implicit : value;
  if (source === null || source === '' || source === 'nenhuma') return null;
  if (source === 'simulador') {
    if (environment === 'production') throw new Error('PF_CC_SOURCE=simulador não é permitido em produção (dados fictícios).');
    return 'simulador';
  }

  if (source === 'vertice') return 'vertice'; // 1.1-B2 (D26 respondida, 22/10)
  throw new Error('PF_CC_SOURCE inválida: use vertice, simulador, nenhuma ou deixe vazia.');
}

/**
 * 1.1-B2 (D26): acesso à API do Vértice. Endereço do servidor (com ou sem "/api/cost-centers/leitura"; desenvolvimento ou
 * homologação), a chave fixa (PF_VERTICE_CHAVE, versão nova) ou o usuário e a senha de leitura (versão antiga) — nenhum deles
 * aparece em mensagem nem log — e, se a autoridade do certificado for interna (B2-Q2), o arquivo dela.
 * [DECISÃO TÉCNICA DE SEGURANÇA] fora de desenvolvimento e teste, só https.
 */
function parseVertice(environment, env) {
  const raw = (env.PF_VERTICE_URL ?? '').trim();
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('PF_VERTICE_URL ausente ou inválida (ex.: https://corp-hmg-api.serbom.com.br).');
  }

  const local = environment === 'development' || environment === 'test';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('PF_VERTICE_URL precisa ser https://.');
  const apiKey = (env.PF_VERTICE_CHAVE ?? '').trim();
  const user = (env.PF_VERTICE_USUARIO ?? '').trim();
  const password = env.PF_VERTICE_SENHA ?? '';
  const path = url.pathname.replace(/\/api\/cost-centers\/leitura\/?$/, '').replace(/\/$/, '');
  const common = { baseUrl: `${url.origin}${path}`, caFile: (env.PF_VERTICE_CA ?? '').trim() || null };
  // 1.1 chave (06/11): com PF_VERTICE_CHAVE, o acesso é a chave fixa (header X-Api-Key); sem ela, o login de antes (B2).
  // Os dois preenchidos = erro ao subir (não escolhe em silêncio). A mensagem diz a variável, nunca o valor.
  if (apiKey !== '') {
    if (user !== '' || password !== '') {
      throw new Error('Preencha PF_VERTICE_CHAVE ou PF_VERTICE_USUARIO e PF_VERTICE_SENHA, não os dois.');
    }

    if (!/^[\x21-\x7e]{1,4096}$/.test(apiKey)) {
      throw new Error('PF_VERTICE_CHAVE inválida: sem espaços nem caracteres especiais de controle, até 4.096 caracteres.');
    }

    return Object.freeze({ ...common, apiKey, user: null, password: null });
  }

  if (user === '' || password === '') {
    throw new Error('Com o Vértice, preencha PF_VERTICE_CHAVE (ou PF_VERTICE_USUARIO e PF_VERTICE_SENHA, acesso antigo).');
  }

  return Object.freeze({ ...common, apiKey: null, user, password });
}

/**
 * 1.1-D (01): de onde vem a hierarquia da árvore (quem fica abaixo de quem). Enquanto a P-78 não é respondida, só existe a
 * fonte FICTÍCIA (sobre os colaboradores fictícios do seed): padrão em desenvolvimento e teste; na homologação só se
 * configurada; em produção é recusada. Sem fonte (vazio ou 'nenhuma'), a tela diz que a árvore ainda não tem fonte.
 * [DECISÃO TÉCNICA DE SEGURANÇA]
 */
function parseOrgChartSource(environment, value) {
  // P-78 decidida (Tadeu, 19/10): fora de desenvolvimento e teste, a hierarquia é a do gestor do centro de custo.
  const source =
    value === undefined || value === ''
      ? environment === 'development' || environment === 'test'
        ? 'ficticia'
        : 'centro-de-custo'
      : value;
  if (source === 'nenhuma') return null;
  if (source === 'centro-de-custo') return 'centro-de-custo';
  if (source === 'ficticia') {
    if (environment === 'production') throw new Error('PF_ORG_SOURCE=ficticia não é permitido em produção (dados fictícios).');
    return 'ficticia';
  }

  throw new Error('PF_ORG_SOURCE inválida: use centro-de-custo, ficticia, nenhuma ou deixe vazia.');
}

function parseOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('PF_PUBLIC_ORIGIN inválida (ex.: https://peopleflow.exemplo).');
  }

  if (url.origin !== value.replace(/\/$/, '')) {
    throw new Error('PF_PUBLIC_ORIGIN deve ser só esquema, host e porta (sem caminho).');
  }

  return url.origin;
}

function parsePort(value, name) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} inválida.`);
  }

  return port;
}
