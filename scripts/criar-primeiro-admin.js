// b10 + 1.1-A14 (P-143) — Pessoas iniciais da homologação (ou produção), criadas por COMANDO NO SERVIDOR, já ativas e sem a
// fila: o primeiro administrador e, na mesma execução, quem aprova o acesso sensível (Diretoria). Única exceção à dupla
// checagem; só roda se ainda não houver administrador ativo, e fica na trilha ("comando de inicialização").
// A senha provisória NUNCA vai para a tela: cada pessoa tem a sua num arquivo próprio (fora do Git). A própria pessoa abre o
// arquivo na máquina, faz o 1º acesso, troca a senha e o arquivo é apagado no mesmo dia (T-05: não é entregue a ninguém).
// Uso: node --env-file=.env scripts/criar-primeiro-admin.js \
//        --email <e-mail do administrador> --grupos ADMIN,GESTOR_AREA --arquivo <arquivo 1> \
//        [--email <e-mail de quem aprova o acesso sensível> --grupos DIRETORIA --arquivo <arquivo 2>]
import { closeSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { loadConfig } from '../src/server/config.js';
import { createPrismaClient, createPrismaContext } from '../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../src/server/adapters/prisma/prisma-credential-store.js';
import { createPrismaAuditStore } from '../src/server/adapters/prisma/prisma-audit-store.js';
import { createAuditTrail } from '../src/server/core/audit/audit-trail.js';
import { bootstrapInitialUsers, parseBootstrapArgs } from './lib/bootstrap-users.js';

let people = [];
try {
  people = parseBootstrapArgs(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

if (people.length === 0) {
  console.error(
    'Uso: --email <e-mail> --grupos ADMIN,... --arquivo <senha provisória> [--email <e-mail> --grupos DIRETORIA --arquivo <outro arquivo>]',
  );
  process.exit(1);
}

const config = loadConfig();
if (config.environment !== 'homologacao' && config.environment !== 'production') {
  console.error('ABORTADO: as pessoas iniciais por comando são só para homologação ou produção.');
  process.exit(1);
}

const prisma = createPrismaClient(config);
try {
  const context = createPrismaContext(prisma);
  const created = await bootstrapInitialUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
    transaction: context.transaction,
    people,
    // Cada arquivo é criado vazio antes de gravar no banco (nunca sobrescreve outro) e preenchido depois; se o banco falhar,
    // os arquivos vazios são apagados. No Windows o modo 0o600 não vale: a proteção é a permissão da pasta (roteiro, seção 2).
    reserveFiles: (files) => {
      const created = [];
      try {
        for (const file of files) {
          closeSync(openSync(file, 'wx', 0o600));
          created.push(file);
        }
      } catch (error) {
        for (const file of created) unlinkSync(file);
        throw new Error(`Não foi possível criar o arquivo de senha (${error.code}); nada foi gravado.`, { cause: error });
      }

      return { release: () => created.forEach((file) => unlinkSync(file)) };
    },
    writeSecret: (file, content) => writeFileSync(file, content, { mode: 0o600, flag: 'r+' }),
  });
  for (const person of created) {
    console.log(`Criado: ${person.email} (grupos ${person.groups.join(', ')}). Senha provisória gravada em ${person.file}.`);
  }

  console.log('Cada pessoa abre o próprio arquivo na máquina, faz o 1º acesso, troca a senha, e o arquivo é apagado no mesmo dia.');
} catch (error) {
  console.error('Não criado:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
