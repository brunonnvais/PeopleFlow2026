// b10 — Primeiro administrador da homologação (ou produção), criado por COMANDO NO SERVIDOR, com senha provisória e troca
// obrigatória no 1º acesso. É a única exceção à dupla checagem: sem nenhum administrador, ninguém poderia aprovar o primeiro
// pedido. Só roda se ainda não houver usuário ativo no grupo ADMIN, e fica na trilha ("comando de inicialização").
// A senha provisória NUNCA vai para a tela: é gravada só no arquivo informado (fora do Git; quem opera o servidor a entrega
// pessoalmente e apaga o arquivo).
// Uso: node --env-file=.env scripts/criar-primeiro-admin.js --email bruno@empresa --arquivo C:\caminho\senha-provisoria.txt
//      [--grupos ADMIN,DP]   (grupos oficiais pelo código; padrão: ADMIN)
import { randomInt, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { loadConfig } from '../src/server/config.js';
import { createPrismaClient, createPrismaContext } from '../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../src/server/adapters/prisma/prisma-credential-store.js';
import { createPrismaAuditStore } from '../src/server/adapters/prisma/prisma-audit-store.js';
import { createAuditTrail } from '../src/server/core/audit/audit-trail.js';
import { applyInitialAccessSeed } from '../src/server/core/access/seed.js';
import { hashPassword } from '../src/server/core/auth/password.js';
import { generateTemporaryPassword, TEMPORARY_PASSWORD_HOURS } from '../src/server/core/auth/password-policy.js';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .map((value, index, all) => (value.startsWith('--') ? [value.slice(2), all[index + 1]] : null))
    .filter(Boolean),
);
const email = String(args.email ?? '')
  .trim()
  .toLowerCase();
const file = args.arquivo;
const groupCodes = String(args.grupos ?? 'ADMIN')
  .split(',')
  .map((code) => code.trim().toUpperCase())
  .filter(Boolean);

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !file || !groupCodes.includes('ADMIN')) {
  console.error('Uso: --email <e-mail corporativo> --arquivo <onde gravar a senha provisória> [--grupos ADMIN,...] (ADMIN obrigatório)');
  process.exit(1);
}

const config = loadConfig();
if (config.environment !== 'homologacao' && config.environment !== 'production') {
  console.error('ABORTADO: o primeiro administrador por comando é só para homologação ou produção.');
  process.exit(1);
}

const prisma = createPrismaClient(config);
try {
  const context = createPrismaContext(prisma);
  const access = createPrismaAccessStore(context);
  const credentials = createPrismaCredentialStore(context);
  if ((await access.listProfiles()).length === 0) await applyInitialAccessSeed(access, randomUUID); // grupos oficiais
  const profiles = await access.listProfiles();
  const byCode = new Map(profiles.map((profile) => [profile.code, profile]));
  const unknown = groupCodes.filter((code) => !byCode.has(code));
  if (unknown.length > 0) throw new Error(`Grupo inexistente: ${unknown.join(', ')}.`);
  const admin = byCode.get('ADMIN');
  const users = await access.listUsers();
  if (users.some((user) => user.active && user.profileIds.includes(admin.id))) {
    throw new Error('Já existe administrador ativo: os demais usuários são criados pela tela Usuários (dupla checagem).');
  }

  if (await credentials.findByLogin(email)) throw new Error('Este e-mail já tem usuário.');
  const temporary = generateTemporaryPassword(randomInt);
  const id = randomUUID();
  const now = new Date();
  const passwordHash = await hashPassword(temporary);
  await context.transaction(async () => {
    await access.saveUser({ id, active: true, profileIds: groupCodes.map((code) => byCode.get(code).id) });
    await credentials.setCredentials(id, email, passwordHash);
    await credentials.setPassword(id, {
      passwordHash,
      passwordHistory: [],
      passwordChangedAt: now.toISOString(),
      mustChangePassword: true,
      temporaryPasswordExpiresAt: new Date(now.getTime() + TEMPORARY_PASSWORD_HOURS * 3_600_000).toISOString(),
    });
    await createAuditTrail({ store: createPrismaAuditStore(context) }).record({
      actorUserId: 'sistema-inicializacao',
      operation: 'create',
      entityType: 'user',
      entityId: id,
      after: { login: email, groups: groupCodes, bootstrap: true },
      correlationId: `inicializacao-${randomUUID()}`,
      context: { actorLogin: 'comando de inicialização no servidor' },
    });
  });
  writeFileSync(
    file,
    `Usuário: ${email}\nSenha provisória (vale ${TEMPORARY_PASSWORD_HOURS} h; troca obrigatória no 1º acesso): ${temporary}\n`,
    {
      mode: 0o600,
      flag: 'wx', // nunca sobrescreve um arquivo existente
    },
  );
  console.log(`Primeiro administrador criado: ${email} (grupos ${groupCodes.join(', ')}).`);
  console.log(`Senha provisória gravada em ${file}. Entregue pessoalmente e apague o arquivo.`);
} catch (error) {
  console.error('Não criado:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
