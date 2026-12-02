#!/usr/bin/env node
// =============================================================================
// PeopleFlow — senha provisória nova SEM e-mail (CT101 sem SMTP; 02/12/2026). Usa a PRÓPRIA função da aplicação:
// UserAdminService.resendAccess (1.1-A8): confere usuário ativo com o 1º acesso pendente, gera a provisória (política da
// aplicação: 16 caracteres, 4 tipos), grava o hash, marca "trocar no 1º acesso", derruba sessões antigas e registra na
// trilha (F37) quem gerou — tudo numa transação. A única troca é o "envio": em vez da caixa de saída, a senha vai para um
// ARQUIVO (600). Ela nunca aparece na tela, no log nem na trilha.
//
// Rodar no CT101, com a senha do deploy (root lê o .env da aplicação):
//   cd /opt/peopleflow/app && sudo node --env-file=/opt/peopleflow/.env /tmp/acesso-provisorio.mjs [--conferir] \
//      --login <e-mail da pessoa> --autor <e-mail de quem gera (ADMIN)> --saida /home/deploy/acesso-provisorio.txt
// 1º mostra só sim/não (conta existe, ativa, grupo Diretoria, 1º acesso pendente; autor ativo com "usuários × editar").
// Depois pede para digitar GERAR. Sem isso, nada muda.
// =============================================================================
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { writeFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const alvoLogin = arg('--login');
const autorLogin = arg('--autor');
const saida = arg('--saida');
// --conferir: só as linhas sim/não (ex.: o 1º acesso foi concluído?) e sai. Nada muda, nada é gravado.
const soConferir = process.argv.includes('--conferir');
if (!alvoLogin || !autorLogin || (!saida && !soConferir)) {
  console.error('Uso: acesso-provisorio.mjs --login <e-mail> --autor <e-mail do ADMIN> --saida <arquivo>');
  process.exit(1);
}
if (saida && existsSync(saida)) {
  console.error(`PARADO: ${saida} já existe (de uma rodada anterior?). Nada foi feito.`);
  process.exit(1);
}

const appDir = process.env.PF_APP_DIR || process.cwd();
const imp = (rel) => import(pathToFileURL(join(appDir, rel)).href);
const { loadConfig } = await imp('src/server/config.js');
const { createPrismaClient, createPrismaContext } = await imp('src/server/adapters/prisma/prisma-context.js');
const { createPrismaAccessStore } = await imp('src/server/adapters/prisma/prisma-access-store.js');
const { createPrismaCredentialStore } = await imp('src/server/adapters/prisma/prisma-credential-store.js');
const { createPrismaCollaboratorStore } = await imp('src/server/adapters/prisma/prisma-collaborator-store.js');
const { createPrismaAuditStore } = await imp('src/server/adapters/prisma/prisma-audit-store.js');
const { createAuditTrail } = await imp('src/server/core/audit/audit-trail.js');
const { createAuthorizer, unionOfActiveProfiles } = await imp('src/server/core/access/authorizer.js');
const { SYSTEM_PROFILE_KEYS } = await imp('src/server/core/access/seed.js');
const { normalizeLogin } = await imp('src/server/core/auth/authentication-service.js');
const { createUserAdminService } = await imp('src/server/core/users/user-admin-service.js');

const simNao = (v) => (v ? 'sim' : 'NÃO');
let prisma = null;
try {
  const config = loadConfig();
  prisma = createPrismaClient(config);
  const context = createPrismaContext(prisma);
  const accessStore = createPrismaAccessStore(context);
  const credentials = createPrismaCredentialStore(context);
  const authorizer = createAuthorizer({ store: accessStore, combineProfiles: unionOfActiveProfiles });
  const trail = createAuditTrail({ store: createPrismaAuditStore(context) });
  const origin = config.auth.publicOrigin;

  // ---- Conferência (só sim/não) ----
  const conta = await credentials.findByLogin(normalizeLogin(alvoLogin));
  const alvo = conta ? await accessStore.getUser(conta.userId) : null;
  const perfis = alvo ? await accessStore.getProfiles(alvo.profileIds) : [];
  const diretoria = perfis.some((p) => p.active === true && p.systemKey === SYSTEM_PROFILE_KEYS.diretoria);
  const autorConta = await credentials.findByLogin(normalizeLogin(autorLogin));
  const autor = autorConta ? await accessStore.getUser(autorConta.userId) : null;
  const identidade = autor ? { userId: autor.id, login: autorConta.login } : null;
  const autorPode = identidade && autor.active === true ? await authorizer.can(identidade, 'users', 'edit') : false;

  console.log(`Conta existe: ${simNao(alvo)}`);
  console.log(`Conta ativa: ${simNao(alvo?.active === true)}`);
  console.log(`Grupo Diretoria (ativo): ${simNao(diretoria)}`);
  console.log(`1º acesso pendente (trocar a senha): ${simNao(conta?.mustChangePassword === true)}`);
  console.log(`Autor ativo e com "usuários × editar": ${simNao(autorPode)}`);
  console.log(`Endereço no arquivo: ${origin}`);
  if (soConferir) {
    console.log('CONFERÊNCIA: nada foi alterado.');
  } else if (!alvo || alvo.active !== true || !diretoria || conta.mustChangePassword !== true || !autorPode || !origin) {
    console.error('PARADO: alguma conferência deu NÃO. Nada foi alterado.');
    process.exitCode = 1;
  } else {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const resposta = (await rl.question('Digite GERAR para criar a senha provisória nova (qualquer outra coisa cancela): ')).trim();
    rl.close();
    if (resposta !== 'GERAR') {
      console.log('Cancelado. Nada foi alterado.');
    } else {
      let senha = null;
      // O "envio" vai para a memória (o arquivo só é gravado depois do commit). Nada na caixa de saída.
      const semEmail = Object.freeze({
        async supersede() {},
        async send(message) {
          senha = /^Senha provisória: (.+)$/m.exec(message.text)?.[1] ?? null;
          if (!senha) throw new Error('formato do e-mail de acesso mudou: senha não encontrada');
        },
      });
      // Trilha da própria aplicação; só o texto do "como" muda (arquivo, não e-mail) e a origem marca o script.
      const audit = Object.freeze({
        ...trail,
        record: (entry) =>
          trail.record({
            ...entry,
            after: { ...entry.after, password: 'provisória nova gerada por script (arquivo, sem e-mail)' },
            context: { ...entry.context, origin: 'resend-access-script' },
          }),
      });
      const service = createUserAdminService({
        accessStore,
        credentials,
        collaborators: createPrismaCollaboratorStore(context),
        authorizer,
        gate: Object.freeze({}), // resendAccess não passa pela fila (exceção U-1, decidida em 20/10)
        audit,
        transaction: context.transaction,
        emailSender: semEmail,
        appOrigin: origin,
      });
      const correlationId = `script-acesso-provisorio-${randomUUID()}`;
      const { expiresAt } = await service.resendAccess(identidade, alvo.id, correlationId);
      const vale = new Date(expiresAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      writeFileSync(
        saida,
        [
          'PeopleFlow (homologação) — primeiro acesso',
          `Endereço: ${origin}`,
          `Usuário: ${conta.login}`,
          `Senha provisória: ${senha}`,
          `Vale até: ${vale} (Brasília). Precisa ser trocada no primeiro acesso.`,
          'Apague este arquivo depois que a pessoa entrar e trocar a senha.',
          '',
        ].join('\n'),
        { mode: 0o600, flag: 'wx' },
      );
      senha = null;
      console.log(`SENHA PROVISÓRIA GERADA (não mostrada). Vale até ${vale}. Trilha: ${correlationId}. Arquivo: ${saida}`);
    }
  }
} catch (error) {
  // Só a classe e o código: a mensagem do driver pode trazer o endereço do banco.
  console.error(`FALHOU (${error?.constructor?.name ?? 'erro'}${error?.code ? ` ${error.code}` : ''}). Nada foi confirmado.`);
  process.exitCode = 2;
} finally {
  await prisma?.$disconnect();
}
