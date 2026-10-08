// Ponto de entrada do servidor (Express — padrão da casa).
// Runtime: Node.js (padrão da casa; formalizar D30 com o Tadeu). Versão 24 LTS mantida.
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
