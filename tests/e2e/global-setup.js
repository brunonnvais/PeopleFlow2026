// Prepara o banco do E2E (pf_test_e2e — banco de TESTE descartável, nunca Development): migrations do Prisma,
// grupos oficiais, usuários FICTÍCIOS (DP, RH, GESTOR, ADMIN e DIRETORIA) com senha aleatória gerada a cada execução (nada no Git) e
// colaboradores FICTÍCIOS para a lista do F38 (pelo caso de uso real; idempotente).
// O servidor do Playwright conecta só na primeira consulta, então a ordem entre este setup e o servidor não importa.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { assertDatabaseMatchesEnvironment } from '../../src/server/db-guard.js';
import { createPrismaClient, createPrismaContext, databaseUrl } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { applyInitialAccessSeed } from '../../src/server/core/access/seed.js';
import { hashPassword } from '../../src/server/core/auth/password.js';
import { E2E_DATABASE, e2eDatabase } from './e2e-database.js';
import { seedFictitiousCollaborators, seedFictitiousCompanies } from '../../scripts/lib/fictitious-collaborators.js';

export default async function globalSetup() {
  assertDatabaseMatchesEnvironment('test', E2E_DATABASE);
  const database = e2eDatabase();
  const admin = await mysql.createConnection({
    host: database.host,
    port: database.port,
    user: database.user,
    password: database.password,
  });
  await admin.query(`CREATE DATABASE IF NOT EXISTS \`${E2E_DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`);
  await admin.end();

  execFileSync(
    process.execPath,
    [fileURLToPath(new URL('../../node_modules/prisma/build/index.js', import.meta.url)), 'migrate', 'deploy'],
    {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      env: { ...process.env, DATABASE_URL: databaseUrl(database) },
      stdio: 'pipe',
    },
  );

  const prisma = createPrismaClient({ environment: 'test', database });
  try {
    // b1: a fila e o registro de gestores recomeçam a cada execução (pedido pendente antigo trava o registro — P-92).
    for (const table of [
      'approval_requests',
      'cost_center_managers',
      // 1.1-A: a cópia dos centros de custo e o registro recomeçam; o simulador (memória do servidor) também recomeça.
      'cost_centers',
      'cost_center_sync_runs',
      'password_reset_tokens',
      'email_outbox',
      'user_profiles',
      'profile_grants',
      'users',
      'profiles',
    ]) {
      await prisma.$executeRawUnsafe(`DELETE FROM \`${table}\``);
    }

    const context = createPrismaContext(prisma);
    const access = createPrismaAccessStore(context);
    const profileIds = await applyInitialAccessSeed(access, randomUUID);
    const password = `E2e-${randomBytes(12).toString('base64url')}`;
    const hash = await hashPassword(password);
    const credentials = createPrismaCredentialStore(context);
    const ids = {};
    for (const profile of ['DP', 'RH', 'GESTOR', 'ADMIN', 'DIRETORIA']) {
      ids[profile] = randomUUID();
      await access.saveUser({ id: ids[profile], active: true, profileIds: [profileIds.get(profile)] });
      await credentials.setCredentials(ids[profile], `e2e.${profile.toLowerCase()}`, hash);
    }

    // AG-6 (Tadeu, 16/11): ver salário não vem do grupo Gestor. Como os gestores do piloto, o e2e.gestor também está num
    // grupo próprio de TESTE com "Salário da minha equipe × ver" (o papel do "Visualiza salário").
    const teamSalaryGroup = randomUUID();
    await access.insertProfile({
      id: teamSalaryGroup,
      systemKey: null,
      code: 'VISUALIZA_SALARIO_TESTE',
      name: 'Visualiza salário (teste)',
      active: true,
      version: 1,
    });
    await access.addGrant({ profileId: teamSalaryGroup, module: 'salary-team', action: 'view' });
    await access.saveUser({ id: ids.GESTOR, active: true, profileIds: [profileIds.get('GESTOR'), teamSalaryGroup] });

    // 1.1-B (P-125): o pedido do RH nos cadastros do RH é aprovado por OUTRA pessoa do RH.
    ids.RH2 = randomUUID();
    // 1.1-F8 (F8-g): o e2e.rh2 também está no grupo de TESTE com "Salário × ver" (o seed oficial não dá salário a ninguém, S6).
    const salaryGroup = randomUUID();
    await access.insertProfile({
      id: salaryGroup,
      systemKey: null,
      code: 'SALARIO_TESTE',
      name: 'Ver salário (teste)',
      active: true,
      version: 1,
    });
    await access.addGrant({ profileId: salaryGroup, module: 'salary', action: 'view' });
    await access.saveUser({ id: ids.RH2, active: true, profileIds: [profileIds.get('RH'), salaryGroup] });
    // 1.1-F8b (P-132): um segundo RH com salário decide as mudanças de salário pedidas pelo e2e.rh2.
    ids.RH3 = randomUUID();
    await access.saveUser({ id: ids.RH3, active: true, profileIds: [profileIds.get('RH'), salaryGroup] });
    await credentials.setCredentials(ids.RH3, 'e2e.rh3', hash);
    await credentials.setCredentials(ids.RH2, 'e2e.rh2', hash);
    // 1.1-S1 (Q-T4): o seed dá "Salário × ver" ao RH; o e2e.rh4 é um RH de TESTE sem ela (as permissões do RH menos o salário),
    // para os testes de "quem não vê salário" (F8b, A6).
    const rhWithoutSalary = randomUUID();
    await access.insertProfile({
      id: rhWithoutSalary,
      systemKey: null,
      code: 'RH_SEM_SALARIO_TESTE',
      name: 'RH sem salário (teste)',
      active: true,
      version: 1,
    });
    for (const grant of await access.findGrants([profileIds.get('RH')])) {
      if (grant.module !== 'salary') await access.addGrant({ profileId: rhWithoutSalary, module: grant.module, action: grant.action });
    }

    ids.RH4 = randomUUID();
    await access.saveUser({ id: ids.RH4, active: true, profileIds: [rhWithoutSalary] });
    await credentials.setCredentials(ids.RH4, 'e2e.rh4', hash);

    // 1.2.1-tela-custo: um segundo DP — o de/para de rubricas pedido pelo e2e.dp é aprovado por outra pessoa do DP (D51).
    ids.DP2 = randomUUID();
    await access.saveUser({ id: ids.DP2, active: true, profileIds: [profileIds.get('DP')] });
    await credentials.setCredentials(ids.DP2, 'e2e.dp2', hash);

    process.env.PF_E2E_LOGIN = 'e2e.dp';
    process.env.PF_E2E_PASSWORD = password;
    // Colaboradores criados pelos testes do F39 (matrícula E2E-...) saem a cada execução; os 30 do seed ficam.
    // b4: também as cargas fictícias do npm run import:exemplos (FIC-X-…) e as prévias/cargas dos testes.
    await prisma.$executeRawUnsafe("DELETE FROM `collaborators` WHERE `registration` LIKE 'E2E-%' OR `registration` LIKE 'FIC-X-%'");
    await prisma.$executeRawUnsafe('DELETE FROM `import_executions`');
    // 1.2-esocial-custo: o custo de pessoal recomeça vazio (importações, linhas, rubricas e de/para)
    for (const table of ['cost_rows', 'cost_imports', 'cost_rubric_overrides', 'cost_rubrics']) {
      await prisma.$executeRawUnsafe('DELETE FROM `' + table + '`'); // nomes fixos da lista acima
    }
    // 1.1-C4 parte 3: procurações de execuções anteriores (os usuários do teste são recriados a cada execução)
    await prisma.$executeRawUnsafe('DELETE FROM `manager_delegations`');
    await prisma.$executeRawUnsafe('DELETE FROM `approval_matrix_rows`'); // 1.1-C4 parte 4
    // b7: o registro LGPD recomeça vazio (base legal não confirmada) a cada execução.
    await prisma.$executeRawUnsafe("DELETE FROM `parameter_values` WHERE `key` LIKE 'lgpd.%'");
    // 1.1-D: o nível de corte do organograma volta ao valor inicial (4) a cada execução.
    await prisma.$executeRawUnsafe("DELETE FROM `parameter_values` WHERE `key` LIKE 'organograma.%'");
    // 1.1-B: itens dos cadastros do RH criados pelos testes saem; as etiquetas PJ e Terceiro (dos colaboradores do seed) ficam.
    await prisma.$executeRawUnsafe("DELETE FROM `hr_records` WHERE NOT (`register` = 'regime-tags' AND `name` IN ('PJ', 'Terceiro'))");
    await seedFictitiousCollaborators({ prisma, environment: 'test', rhUserId: ids.RH, dpUserId: ids.DP, count: 30 });
    // b8: empresas fictícias do eSocial (código × raiz do CNPJ), sempre do zero.
    await prisma.$executeRawUnsafe("DELETE FROM `parameter_values` WHERE `key` = 'companies.registry'");
    await seedFictitiousCompanies({ prisma, environment: 'test' });
  } finally {
    await prisma.$disconnect();
  }
}
