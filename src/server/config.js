// Configuração por ambiente, só por variáveis de ambiente (nenhum segredo no repositório).
// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] formato das variáveis até o padrão da casa (docs/padrao-imobgest-pendente.md).
import { assertDatabaseMatchesEnvironment } from './db-guard.js';

const ENVIRONMENTS = new Set(['development', 'test', 'production']);

/**
 * Lê e valida a configuração. Falha cedo, sem expor valores secretos na mensagem.
 * @param {Record<string, string | undefined>} env
 */
export function loadConfig(env = process.env) {
  // [DECISÃO TÉCNICA DE SEGURANÇA] PF_ENV é obrigatório, sem padrão: um servidor implantado sem a variável não pode cair em
  // "development" (que, por exemplo, aceitaria o portão D10 que aplica direto). Falha fechada.
  const environment = env.PF_ENV;
  if (!ENVIRONMENTS.has(environment)) {
    throw new Error(`PF_ENV ausente ou inválido: use development, test ou production.`);
  }

  const port = parsePort(env.PF_HTTP_PORT ?? '5080', 'PF_HTTP_PORT');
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

  const auth = Object.freeze({ jwtSecret, sessionMinutes: 30 });
  return Object.freeze({ environment, port, database, auth });
}

function parsePort(value, name) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} inválida.`);
  }

  return port;
}
