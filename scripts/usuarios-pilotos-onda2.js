#!/usr/bin/env node
// NSI-237 — Usuários e permissões da instância dos PILOTOS da Onda 2 (só dados fictícios). PRÉVIA por padrão: nada é gravado
// sem --criar (e o --criar só roda depois do "pode criar" do Bruno). Nada direto no banco; nenhuma exceção nova à fila:
//
//   1. primeiro-admin  (no CT101) — o comando de inicialização que já existe (scripts/criar-primeiro-admin.js, P-143): o Bruno
//                      (ADMIN) e quem aprova o acesso sensível (DIRETORIA). É a única exceção à dupla checagem e só roda com o
//                      banco sem administrador. Este script só MONTA e mostra o comando (prévia); quem roda é o Bruno, no
//                      servidor, com a senha do deploy.
//   2. usuarios        (pela API, logado como o administrador) — Meire (DP), Ivonilda (RH), Gestor A (GESTOR + Visualiza
//                      salário), Gestor B (GESTOR) e os usuários de APOIO do roteiro (RH que pede, RH que aprova, DP). Cada
//                      um vira PEDIDO na Central (RH ou, com salário, a Diretoria aprova); o usuário nasce com o 1º acesso
//                      pendente (senha provisória e troca obrigatória). Sem envio de e-mail na instância, a API recusa (503,
//                      D53): a prévia avisa e nada é enviado.
//   3. permissoes      (pela API) — as permissões que cada roteiro pede, nos grupos RH, DP e GESTOR (só acrescenta). Vira
//                      pedido na Central (RH aprova; quem pediu não aprova).
//   4. acessos         (no CT101) — a senha provisória de cada pessoa sem e-mail: deploy/servidor/acesso-provisorio.mjs
//                      (arquivo 600, nunca na tela). Este script só monta os comandos (prévia).
//
// Os e-mails NUNCA vão para o Git nem para a tela: ficam num arquivo JSON fora do Git (modelo em
// docs/homologacao/pilotos-onda2-pessoas.modelo.json); a saída mostra só a máscara (b***@dominio). A senha do administrador
// vem de PF_CARGA_SENHA (janela separada). Só aceita a instância dos pilotos (como a carga).
//
// Uso:
//   node scripts/usuarios-pilotos-onda2.js --etapa primeiro-admin --pessoas <arquivo fora do Git>
//   read -rs PF_CARGA_SENHA && export PF_CARGA_SENHA
//   node scripts/usuarios-pilotos-onda2.js --endereco https://peopleflow-teste.serbom.com.br --pessoas <arquivo> \
//        --etapa usuarios|permissoes [--criar]
//   node scripts/usuarios-pilotos-onda2.js --etapa acessos --pessoas <arquivo>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createClient, pilotOrigin } from './carga-pilotos-onda2.js';

export const STAGES = Object.freeze(['primeiro-admin', 'usuarios', 'permissoes', 'acessos']);
export const PEOPLE_KEYS = Object.freeze([
  'admin',
  'diretoria',
  'meire',
  'ivonilda',
  'gestorA',
  'gestorB',
  'apoioRh',
  'apoioRh2',
  'apoioDp',
]);

/** Quem entra pela API (etapa 2), com os grupos (códigos) de cada roteiro. O admin e a Diretoria vêm da etapa 1. */
export const PILOT_USERS = Object.freeze([
  { key: 'meire', label: 'Meire (DP, roteiro de 15/01)', groups: ['DP'] },
  { key: 'ivonilda', label: 'Ivonilda (RH, roteiro de 18/01)', groups: ['RH'] },
  { key: 'gestorA', label: 'Gestor A (roteiro de 20/01)', groups: ['GESTOR', 'VISUALIZA_SALARIO'] },
  { key: 'gestorB', label: 'Gestor B (roteiro de 20/01)', groups: ['GESTOR'] },
  { key: 'apoioRh', label: 'Apoio RH — pede (cargas e pedidos)', groups: ['RH'] },
  { key: 'apoioRh2', label: 'Apoio RH — outra pessoa do RH (aprova)', groups: ['RH'] },
  { key: 'apoioDp', label: 'Apoio DP — aprova quando o piloto não é o DP', groups: ['DP'] },
]);

/** Permissões que os roteiros pedem ("Para a equipe" de cada roteiro), além das sementes. Só acrescenta. */
export const PILOT_GRANTS = Object.freeze({
  RH: [
    ['absences', 'create'],
    ['vacation-balances', 'view'],
    ['vacation-balances', 'create'],
    ['absence-types', 'view'],
    ['absence-types', 'edit'],
    ['justification-reasons', 'view'],
    ['justification-reasons', 'edit'],
    ['time-punches', 'create'],
  ],
  DP: [
    ['vacation-balances', 'view'],
    ['benefit-presence', 'view'],
    ['benefit-presence', 'export'],
  ],
  GESTOR: [['absences-team', 'create']],
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** e-mail → "b***@dominio" (nunca o e-mail inteiro na saída). */
export const maskEmail = (email) => {
  const [local, domain] = String(email).split('@');
  return `${local.slice(0, 1)}***@${domain ?? '?'}`;
};

/** Lê e confere o arquivo de pessoas: todas as chaves, e-mails válidos e diferentes. */
export function parsePeople(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Arquivo de pessoas inválido (JSON).');
  }

  const missing = PEOPLE_KEYS.filter((key) => !EMAIL.test(String(data?.[key] ?? '').trim()));
  if (missing.length > 0) throw new Error(`Arquivo de pessoas: falta e-mail válido em ${missing.join(', ')}.`);
  const people = Object.fromEntries(PEOPLE_KEYS.map((key) => [key, String(data[key]).trim().toLowerCase()]));
  const emails = Object.values(people);
  if (new Set(emails).size !== emails.length) throw new Error('Arquivo de pessoas: cada pessoa precisa de um e-mail diferente.');
  return people;
}

export function parseArgs(argv) {
  const options = { send: false };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = () => {
      index += 1;
      if (argv[index] === undefined) throw new Error(`Falta o valor de ${flag}.`);
      return argv[index];
    };

    if (flag === '--endereco') options.origin = pilotOrigin(value());
    else if (flag === '--pessoas') options.peopleFile = value();
    else if (flag === '--etapa') options.stage = value();
    else if (flag === '--criar') options.send = true;
    else throw new Error(`Opção desconhecida: ${flag}`);
  }

  if (!STAGES.includes(options.stage)) throw new Error(`Informe --etapa: ${STAGES.join(', ')}.`);
  if (!options.peopleFile) throw new Error('Informe --pessoas (arquivo JSON fora do Git).');
  const online = ['usuarios', 'permissoes'].includes(options.stage);
  if (online && !options.origin) throw new Error('Informe --endereco (instância dos pilotos).');
  if (!online && options.send) throw new Error(`A etapa ${options.stage} roda no servidor: aqui só a prévia do comando.`);
  return options;
}

const SERVER_APP = '/opt/peopleflow-pilotos/app';
const SERVER_ENV = '/opt/peopleflow-pilotos/.env';
const SECRET_DIR = '/home/deploy/pilotos-acessos';

/** Etapa 1: o comando de inicialização (Bruno = ADMIN; quem aprova o acesso sensível = DIRETORIA). */
export function bootstrapCommand(people) {
  return [
    `sudo install -d -m 700 -o deploy -g deploy ${SECRET_DIR}`,
    `cd ${SERVER_APP} && sudo node --env-file=${SERVER_ENV} scripts/criar-primeiro-admin.js \\`,
    `  --email ${people.admin} --grupos ADMIN --arquivo ${SECRET_DIR}/admin.txt \\`,
    `  --email ${people.diretoria} --grupos DIRETORIA --arquivo ${SECRET_DIR}/diretoria.txt`,
    `sudo chown deploy:deploy ${SECRET_DIR}/admin.txt ${SECRET_DIR}/diretoria.txt   # 600; cada pessoa abre o seu e apaga no mesmo dia`,
  ];
}

/** Etapa 4: senha provisória de cada pessoa da etapa 2, sem e-mail (arquivo 600 no servidor). */
export function accessCommands(people) {
  return PILOT_USERS.map(
    (user) =>
      `cd ${SERVER_APP} && sudo PF_APP_DIR=${SERVER_APP} node --env-file=${SERVER_ENV} /tmp/acesso-provisorio.mjs --login ${people[user.key]} --autor ${people.admin} --saida ${SECRET_DIR}/${user.key}.txt && sudo chown deploy:deploy ${SECRET_DIR}/${user.key}.txt`,
  );
}

/** Mostra um comando com os e-mails mascarados (a versão para copiar é montada na máquina do Bruno, nunca no chat). */
const masked = (line, people) => Object.values(people).reduce((text, email) => text.split(email).join(maskEmail(email)), line);

/** Etapa 2: o plano (quem criar, com que grupos) — só leitura. */
export async function planUsers(client, people) {
  const options = await client.get('/api/usuarios/grupos');
  if (options.status !== 200) throw new Error(`Grupos para criar usuário: resposta ${options.status} — ${options.json?.error ?? ''}`);
  const byCode = new Map(options.json.itens.map((group) => [group.codigo, group]));
  const plan = [];
  for (const user of PILOT_USERS) {
    const email = people[user.key];
    const found = await client.get(`/api/usuarios?busca=${encodeURIComponent(email)}`);
    const exists = found.status === 200 && found.json.itens.some((row) => String(row.email).toLowerCase() === email);
    const missingGroups = user.groups.filter((code) => !byCode.has(code));
    plan.push({
      ...user,
      email,
      groupIds: user.groups.filter((code) => byCode.has(code)).map((code) => byCode.get(code).id),
      action: exists ? 'já existe' : missingGroups.length > 0 ? `grupo inexistente: ${missingGroups.join(', ')}` : 'criar',
    });
  }

  return { plan, emailAvailable: options.json.envioDisponivel !== false };
}

/** Etapa 3: o que falta em cada grupo — só leitura. */
export async function planGrants(client) {
  const plan = [];
  for (const [code, wanted] of Object.entries(PILOT_GRANTS)) {
    const list = await client.get(`/api/grupos?busca=${encodeURIComponent(code)}`);
    const group = list.json?.itens?.find((item) => item.codigo === code);
    if (!group) throw new Error(`Grupo ${code} não encontrado.`);
    const detail = await client.get(`/api/grupos/${group.id}`);
    if (detail.status !== 200) throw new Error(`Grupo ${code}: resposta ${detail.status}.`);
    const granted = detail.json.matriz.flatMap((entry) =>
      entry.acoes.filter((item) => item.concedida).map((item) => `${entry.modulo}:${item.acao}`),
    );
    const add = wanted.map(([module, action]) => `${module}:${action}`).filter((key) => !granted.includes(key));
    const labels = new Map(detail.json.matriz.map((entry) => [entry.modulo, entry.rotulo]));
    plan.push({ code, id: group.id, version: detail.json.versao, granted, add, labels });
  }

  return plan;
}

export async function runStage({ client, stage, people, send = false }) {
  const lines = [];
  const log = (line) => lines.push(line);

  if (stage === 'primeiro-admin') {
    log('Prévia — comando de inicialização no CT101 (instância dos pilotos; só roda com o banco sem administrador):');
    for (const line of bootstrapCommand(people)) log(`  ${masked(line, people)}`);
    log('Cria 2 pessoas já ativas, com senha provisória num arquivo 600 cada e troca obrigatória no 1º acesso:');
    log(`  ${maskEmail(people.admin)} → ADMIN; ${maskEmail(people.diretoria)} → DIRETORIA (aprova o acesso sensível).`);
  } else if (stage === 'acessos') {
    log('Prévia — senha provisória sem e-mail (CT101), uma por pessoa da etapa usuarios, depois de aprovada a criação:');
    for (const line of accessCommands(people)) log(`  ${masked(line, people)}`);
  } else if (stage === 'usuarios') {
    const { plan, emailAvailable } = await planUsers(client, people);
    for (const row of plan) log(`Prévia — ${row.label}: ${maskEmail(row.email)} → ${row.groups.join(' + ')} · ${row.action}`);
    const toCreate = plan.filter((row) => row.action === 'criar');
    log(`${toCreate.length} a criar, ${plan.filter((row) => row.action === 'já existe').length} já existem.`);
    if (!emailAvailable) {
      log('BLOQUEIO: esta instância está sem envio de e-mail; criar usuário responde 503 (D53). Nada é enviado.');
      if (send) throw new Error('Sem envio de e-mail na instância: configure o envio antes (ver pilotos-onda2-preparacao.md).');
    }

    if (plan.some((row) => row.action.startsWith('grupo inexistente'))) {
      throw new Error('Há grupo inexistente: nada é enviado.');
    }

    if (send) {
      for (const row of toCreate) {
        const result = await client.postJson('/api/usuarios', { email: row.email, grupos: row.groupIds });
        if (![201, 202].includes(result.status)) {
          throw new Error(`${row.label}: resposta ${result.status} — ${result.json?.error ?? ''}`);
        }

        log(`${row.label}: pedido criado${result.json?.aprovacao ? ` (${result.json.aprovacao})` : ''}. Aprovação na Central.`);
      }
    }
  } else if (stage === 'permissoes') {
    const plan = await planGrants(client);
    for (const group of plan) {
      const added = group.add.map((key) => {
        const [module, action] = key.split(':');
        return `${group.labels.get(module) ?? module} × ${action}`;
      });
      log(`Prévia — ${group.code}: ${added.length === 0 ? 'nada a acrescentar' : `acrescentar ${added.join('; ')}`}`);
    }

    if (send) {
      for (const group of plan.filter((item) => item.add.length > 0)) {
        const permissoes = [...group.granted, ...group.add].map((key) => {
          const [modulo, acao] = key.split(':');
          return { modulo, acao };
        });
        const result = await client.putJson(`/api/grupos/${group.id}/permissoes`, { permissoes, versao: group.version });
        if (![200, 202].includes(result.status)) {
          throw new Error(`${group.code}: resposta ${result.status} — ${result.json?.error ?? ''}`);
        }

        log(`${group.code}: ${result.status === 202 ? 'pedido criado; aprovação na Central' : 'gravado'}.`);
      }
    }
  }

  if (!send) log('Nada foi gravado (só prévia).');
  return lines;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const people = parsePeople(readFileSync(options.peopleFile, 'utf8'));
  let client = null;
  if (options.origin) {
    const password = process.env.PF_CARGA_SENHA;
    if (!password) throw new Error('Defina PF_CARGA_SENHA numa janela separada (read -rs PF_CARGA_SENHA && export PF_CARGA_SENHA).');
    client = createClient(options.origin);
    await client.login(people.admin, password);
  }

  for (const line of await runStage({ client, people, ...options })) console.log(line);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(`Erro: ${error.message}`);
    process.exitCode = 1;
  });
}
