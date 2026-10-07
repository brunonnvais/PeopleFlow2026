// Ponto de entrada do servidor da fundação.
// Runtime: Node.js LTS como [ASSUNÇÃO TÉCNICA TEMPORÁRIA] (não é [DEF]; ver docs/decisoes-tecnicas/0002-runtime-provisorio.md).
import { createServer } from 'node:http';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createApp } from './http/app.js';

const logger = createLogger({ level: process.env.PF_LOG_LEVEL ?? 'info' });

let config;
try {
  config = loadConfig();
} catch (error) {
  logger.error('Configuração inválida; o servidor não foi iniciado.', { error });
  process.exit(1);
}

const server = createServer(createApp({ logger }));
server.listen(config.port, '127.0.0.1', () => {
  logger.info('PeopleFlow iniciado.', { environment: config.environment, port: config.port });
});

const shutdown = (signal) => {
  logger.info('Encerrando.', { signal });
  server.close(() => process.exit(0));
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
