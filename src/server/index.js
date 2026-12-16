// Ponto de entrada do servidor (Express — padrão da casa). Raiz de composição: liga configuração, Prisma/MySQL,
// repositórios e casos de uso. Runtime: Node.js (padrão da casa; formalizar D30 com o Tadeu). Versão 24 LTS mantida.
import { createServer } from 'node:http';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createPrismaClient } from './adapters/prisma/prisma-context.js';
import { composeApp } from './composition.js';

const logger = createLogger({ level: process.env.PF_LOG_LEVEL ?? 'info' });

let config;
try {
  config = loadConfig();
  if (!config.auth.jwtSecret) {
    throw new Error('PF_JWT_SECRET ausente: o login não funciona sem ele (veja .env.example).');
  }
} catch (error) {
  logger.error('Configuração inválida; o servidor não foi iniciado.', { error });
  process.exit(1);
}

const prisma = createPrismaClient(config);
const app = composeApp({ prisma, logger, config });

const server = createServer(app);
// 1.1-G2: envio de até 250 MB da checagem do eSocial (cerca de 7 min a 5 Mbit/s) — requisição de até 15 min (o padrão do Node
// é 5 min); o tempo para receber os cabeçalhos continua o padrão (curto).
server.requestTimeout = 15 * 60 * 1000;
server.listen(config.port, config.bindHost, () => {
  logger.info('PeopleFlow iniciado.', { environment: config.environment, port: config.port });
  if (config.environment !== 'production' && config.scrambleRealData === false) {
    // 1.1-E (AA-2): visível no log de início — dado real com CPF e salário como estão no arquivo (o registro LGPD continua exigido)
    logger.warn(
      config.maskSalary
        ? 'Dado real SEM embaralhamento do CPF (PF_EMBARALHAR_DADO_REAL=nao); salário do cadastro MASCARADO na carga e na leitura, inclusive o gravado antes (PF_MASCARAR_SALARIO=sim, AA-17); custo do eSocial real e cifrado (P-161).'
        : 'Dado real SEM embaralhamento (PF_EMBARALHAR_DADO_REAL=nao): CPF e salário entram como estão no arquivo.',
    );
  }
});

// b7 (LGPD, P-104): limpeza por retenção ao iniciar e a cada 24 h. Falha não derruba o servidor (fica no log).
const runRetention = () => app.locals.retentionJob.run().catch((error) => logger.error('LGPD: falha na limpeza por retenção.', { error }));
runRetention();
setInterval(runRetention, 24 * 60 * 60 * 1000).unref();

// 1.1-A (03; 7.1): sincronização dos centros de custo ao iniciar e de hora em hora (completa uma vez por dia; o núcleo decide).
// Sem origem configurada, não faz nada. Falha fica no registro da sincronização e no log; não derruba o servidor.
// A da subida fica registrada como "Na inicialização"; a de hora em hora, como "Agendada".
const runCostCenterSync = (options) =>
  app.locals.costCenterSync
    .runScheduled(options)
    .catch((error) => logger.error('Centros de custo: falha na sincronização agendada.', { error }));
runCostCenterSync({ startup: true });
setInterval(() => runCostCenterSync(), 60 * 60 * 1000).unref();

// Onda 3 / O3-3 (AK-4): leitura do P2P a cada PF_P2P_INTERVALO_MINUTOS (padrão 10). Sem origem, ou com dado real sem o
// tratamento P2P confirmado no registro LGPD (AK-6), não faz nada. Falha fica no registro da leitura e no log.
if (app.locals.p2pIntervalMinutes) {
  const runP2pRead = () => app.locals.p2pSync.runScheduled().catch((error) => logger.error('P2P: falha na leitura agendada.', { error }));
  runP2pRead();
  setInterval(runP2pRead, app.locals.p2pIntervalMinutes * 60 * 1000).unref();
}

// NSI-12: leitura agendada do RHiD (Control iD); sem origem, ou sem o registro LGPD do ponto com dado real, não chama a API
if (app.locals.rhidIntervalMinutes) {
  const runRhidRead = () =>
    app.locals.rhidSync.runScheduled().catch((error) => logger.error('RHiD: falha na leitura agendada.', { error }));
  runRhidRead();
  setInterval(runRhidRead, app.locals.rhidIntervalMinutes * 60 * 1000).unref();
}

// 1.1-A7 (U-4): entrega dos e-mails pendentes ao iniciar e a cada 30 s (as tentativas esperam o próprio prazo). Sem SMTP
// configurado, não há entregador. Falha não derruba o servidor (fica no log, sem o conteúdo).
if (app.locals.emailDelivery) {
  const runEmailDelivery = () =>
    app.locals.emailDelivery.deliverDue().catch((error) => logger.error('E-mail: falha na rodada de entrega.', { error }));
  runEmailDelivery();
  setInterval(runEmailDelivery, 30 * 1000).unref();
}

// 1.1-C4 parte 4 (9.1; P-78): escalonamento das etapas com prazo vencido, ao iniciar e a cada 15 minutos. Sem prazo
// configurado (parâmetro da Central), não faz nada. Falha não derruba o servidor (fica no log).
const runEscalation = () =>
  app.locals
    .escalation()
    .then(({ failed }) => failed > 0 && logger.error('Central: pedidos com falha no escalonamento.', { failed }))
    .catch((error) => logger.error('Central: falha na rodada de escalonamento.', { error }));
runEscalation();
setInterval(runEscalation, 15 * 60 * 1000).unref();

const shutdown = (signal) => {
  logger.info('Encerrando.', { signal });
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
