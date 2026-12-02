#!/usr/bin/env node
// =============================================================================
// PeopleFlow — fila de e-mails herdada da 8443 (02/12/2026). Usa a configuração e o Prisma da PRÓPRIA aplicação.
//
// Por quê: na 8443 os e-mails iam para o Mailpit. A cópia trouxe a tabela email_outbox para o CT101. Na 1.2.9, com SMTP
// configurado, o entregador manda ao subir e a cada 30 s tudo o que estiver "pending" (e devolve a "pending" o que ficou
// "sending"). Uma pendência antiga sairia para uma pessoa real no dia em que a caixa do M365 entrar no .env.
//
//   --simular   (padrão) só imprime os totais por status. Não muda nada.
//   --confirmo  pending e sending CRIADOS ANTES DO CORTE → "superseded" (o status que a aplicação já usa para cancelar),
//               texto apagado, sem nova tentativa. Imprime os totais antes e depois. Uma transação.
//   --trava     para o systemd (ExecStartPre): sai com erro se o SMTP estiver ligado E sobrar pending/sending de antes
//               do corte. Sem SMTP, sempre passa (não há entregador).
//
// Rodar no CT101 (como o usuário da aplicação, que lê o .env; com a senha do deploy):
//   cd /opt/peopleflow/app && sudo -u peopleflow node --env-file=/opt/peopleflow/.env /opt/peopleflow/cancelar-fila-antiga.mjs --simular
// Nada de dado aparece: só status e contagens (nem endereço, nem assunto, nem texto).
// =============================================================================
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

// Tudo o que existia na fila ao fim da mudança (16h29 de 02/12 em Brasília). Depois disso, sem SMTP, a 1.2.9 não grava
// e-mail nenhum; com SMTP, o que for criado depois é da operação normal e não entra na trava.
const CORTE = new Date('2026-12-02T19:30:00.000Z');
const NOTA = 'cancelado: fila herdada da 8443 (02/12/2026)';
const ABERTOS = ['pending', 'sending'];

const modo = process.argv.includes('--confirmo') ? 'confirmo' : process.argv.includes('--trava') ? 'trava' : 'simular';
const smtpLigado = Boolean(process.env.PF_SMTP_HOST);
// Sem SMTP não há entregador: a trava passa sem abrir o banco (não atrasa nem derruba a subida do serviço).
if (modo === 'trava' && !smtpLigado) {
  console.log('Fila de e-mails: SMTP desligado, nada a travar.');
  process.exit(0);
}

const appDir = process.env.PF_APP_DIR || process.cwd();
const { loadConfig } = await import(pathToFileURL(join(appDir, 'src/server/config.js')).href);
const { createPrismaClient } = await import(pathToFileURL(join(appDir, 'src/server/adapters/prisma/prisma-context.js')).href);

let prisma = null;

async function totais(rotulo) {
  const grupos = await prisma.emailOutbox.groupBy({ by: ['status'], _count: { _all: true }, orderBy: { status: 'asc' } });
  const comTexto = await prisma.emailOutbox.count({ where: { NOT: { body: '' } } });
  const abertosAntigos = await prisma.emailOutbox.count({ where: { status: { in: ABERTOS }, sentAt: { lt: CORTE } } });
  const linha = grupos.map((g) => `${g.status}=${g._count._all}`).join(' ') || '(vazia)';
  console.log(`${rotulo}: ${linha} · com texto guardado=${comTexto} · pending/sending de antes do corte=${abertosAntigos}`);
  return abertosAntigos;
}

try {
  const config = loadConfig();
  prisma = createPrismaClient(config);
  console.log(`Fila de e-mails (${config.environment}, banco ${config.database.name}) · SMTP ${smtpLigado ? 'LIGADO' : 'desligado'} · modo ${modo}`);
  if (modo === 'trava') {
    const abertos = await totais('Totais');
    if (smtpLigado && abertos > 0) {
      console.error(`TRAVA: SMTP ligado e ${abertos} e-mail(s) da fila herdada ainda pendente(s). O serviço não sobe.`);
      console.error('Rode antes: cancelar-fila-antiga.mjs --confirmo (docs/homologacao/publicacao-lustoza.md, seção 9).');
      process.exitCode = 1;
    }
  } else if (modo === 'simular') {
    await totais('Totais');
    console.log('SIMULAÇÃO: nada foi alterado.');
  } else {
    await totais('Antes');
    const { count } = await prisma.$transaction((tx) =>
      tx.emailOutbox.updateMany({
        where: { status: { in: ABERTOS }, sentAt: { lt: CORTE } },
        data: { status: 'superseded', body: '', nextAttemptAt: null, lastError: NOTA },
      }),
    );
    console.log(`Cancelados: ${count}.`);
    const sobra = await totais('Depois');
    if (sobra > 0) {
      console.error('ATENÇÃO: ainda há pendências de antes do corte. Não ligue o SMTP.');
      process.exitCode = 1;
    }
  }
} catch (error) {
  // Só a classe e o código: a mensagem do driver pode trazer o endereço do banco.
  console.error(`FALHOU (${error?.constructor?.name ?? 'erro'}${error?.code ? ` ${error.code}` : ''}). Nada foi confirmado.`);
  process.exitCode = 2;
} finally {
  await prisma?.$disconnect();
}
