// b5 — Usuários (v2.4 6.6): o TI cria o login (L1) pelo e-mail corporativo (L2), com os grupos (6.7) e o vínculo ao
// cadastro do colaborador (L8). Criar, inativar/reativar e trocar o vínculo passam pela fila do b1 (P-97): quem criou não
// aprova; grupo com salário ou Gestor de área → acesso sensível (S5, S9; P-93); o resto → RH (P-94).
// A senha provisória só nasce na APROVAÇÃO (nunca fica no pedido nem na trilha) e vai por e-mail (L3; D53: interface).
// Vínculo pelo colaborador escolhido na lista, nunca pelo CPF digitado (P-98): o ADMIN não vê o CPF (P-83).
import { randomInt as cryptoRandomInt, randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { NotFoundError, PendingDecisionError, ValidationError } from '../shared/errors.js';
import { SYSTEM_PROFILE_KEYS } from '../access/seed.js';
import { SELF_GRANT_FORBIDDEN } from '../access/catalog.js';
import { CPF_PERMISSION } from '../collaborators/collaborator-grid.js';
import { formatCpf, maskCpf } from '../shared/values.js';
import { defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { LOGIN_MAX_LENGTH, normalizeLogin } from '../auth/authentication-service.js';
import { hashPassword } from '../auth/password.js';
import { TEMPORARY_PASSWORD_HOURS, generateTemporaryPassword } from '../auth/password-policy.js';
import { isMailbox } from '../email/mailbox.js';
import { AUTOMATIC_FOOTER } from '../email/central-notice.js';

const MODULE = 'users';
const ACCESS_ROUTING = Object.freeze({ steps: [Object.freeze({ kind: 'access' })] });
const HR_ROUTING = Object.freeze({ steps: [Object.freeze({ kind: 'hr' })] });

export const USER_GRID = defineGrid({
  id: 'usuarios',
  columns: [
    { key: 'email', label: 'E-mail', type: 'text', field: 'login', filter: true, searchable: true, principal: true },
    { key: 'grupos', label: 'Grupos', type: 'text', field: 'groups', filter: true, searchable: true },
    { key: 'colaborador', label: 'Colaborador', type: 'text', field: 'collaborator', filter: true, searchable: true },
    {
      key: 'senha',
      label: 'Senha',
      type: 'list',
      field: 'password',
      filter: true,
      options: [
        { value: 'definitiva', stored: 'final', label: 'Definitiva' },
        { value: 'provisoria', stored: 'temporary', label: 'Provisória (1º acesso pendente)' },
      ],
    },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'status',
      filter: true,
      options: [
        { value: 'ativo', stored: 'active', label: 'Ativo' },
        { value: 'inativo', stored: 'inactive', label: 'Inativo' },
      ],
    },
  ],
  defaultSort: { key: 'email', direction: 'asc' },
});

/**
 * @param {{ accessStore: object, credentials: object, collaborators: { findById(id: string): Promise<object|null> },
 *           authorizer: object, gate: object, audit: object, transaction?: Function,
 *           emailSender: { send(message: object): Promise<void> }|null, appOrigin: string, clock?: () => Date,
 *           newId?: () => string, randomInt?: (max: number) => number, now?: () => number }} deps
 *   clock — relógio das regras de senha (validade da provisória); a trilha usa o relógio real.
 *   now — relógio do limite de reenvio do e-mail de acesso (1.1-A8).
 */
export function createUserAdminService({
  accessStore,
  credentials,
  collaborators,
  authorizer,
  gate,
  audit,
  transaction,
  emailSender,
  appOrigin,
  clock = () => new Date(),
  newId = randomUUID,
  randomInt = cryptoRandomInt,
  now = () => Date.now(),
}) {
  /** 1.1-A8: último reenvio do e-mail de acesso por usuário (limite de 1 minuto, U-3). */
  const lastResend = new Map();

  /** E-mail de acesso (criação e reenvio): endereço, usuário e a senha provisória — só no e-mail, nunca na tela nem na trilha. */
  const accessEmail = (login, temporary, { resend = false } = {}) => ({
    to: login,
    kind: resend ? 'reenvio-acesso' : 'acesso',
    subject: 'Seu acesso ao PeopleFlow',
    text: [
      'Olá.',
      '',
      resend
        ? 'Este é o reenvio do seu acesso ao PeopleFlow. A senha provisória anterior deixou de valer.'
        : 'Foi criado um acesso ao PeopleFlow para este e-mail.',
      `Endereço: ${appOrigin}/login`,
      `Usuário: ${login}`,
      `Senha provisória: ${temporary}`,
      '',
      `A senha provisória vale ${TEMPORARY_PASSWORD_HOURS} horas e precisa ser trocada no primeiro acesso.`,
      'Se você não esperava este e-mail, avise o TI.',
      '',
      AUTOMATIC_FOOTER, // NSI-364: remetente "não responda"
    ].join('\n'),
  });

  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: MODULE, entityType: 'user', ...change },
      persist,
    );

  async function groupsOf(profileIds) {
    const profiles = await accessStore.getProfiles(profileIds);
    return profiles.sort((a, b) => a.code.localeCompare(b.code));
  }

  /** Grupo com "Salário × ver" (total ou equipe) ou o Gestor de área → acesso sensível; o resto → RH. */
  async function routingFor(profileIds) {
    const profiles = await accessStore.getProfiles(profileIds);
    const grants = await accessStore.findGrants(profileIds);
    const sensitive =
      profiles.some((profile) => profile.systemKey === SYSTEM_PROFILE_KEYS.gestorArea) ||
      grants.some((grant) => SELF_GRANT_FORBIDDEN.has(`${grant.module}|${grant.action}`)); // 1.1-S1: também o alcance de equipe (T-16)
    return sensitive ? ACCESS_ROUTING : HR_ROUTING;
  }

  /** Colaborador como aparece no pedido e na trilha: nome, matrícula e empresa — sem CPF. */
  const collaboratorLabel = (collaborator) =>
    collaborator
      ? `${collaborator.name ?? collaborator.registration} (matrícula ${collaborator.registration}, ${collaborator.companyCode ?? '—'})`
      : null;

  async function requireCollaboratorToLink(collaboratorId, userId) {
    if (collaboratorId === null || collaboratorId === undefined || collaboratorId === '') return null;
    const collaborator = typeof collaboratorId === 'string' ? await collaborators.findById(collaboratorId) : null;
    if (!collaborator) throw new ValidationError('invalid-collaborator', 'Escolha um colaborador da lista.', { field: 'colaborador' });
    const owner = await credentials.findByCollaborator(collaboratorId);
    if (owner && owner !== userId) {
      throw new ValidationError('collaborator-linked', 'Este colaborador já está vinculado a outro usuário.', { field: 'colaborador' });
    }

    return collaborator;
  }

  async function snapshotOf(user, account) {
    const collaborator = account?.collaboratorId ? await collaborators.findById(account.collaboratorId) : null;
    return {
      login: account?.login ?? null,
      groups: (await groupsOf(user.profileIds)).map((profile) => profile.code),
      active: user.active === true,
      collaborator: collaboratorLabel(collaborator),
    };
  }

  /** Sempre fica alguém ativo administrando os grupos (F35-RN-007), também ao inativar um usuário. */
  async function assertAdministratorRemains(userId) {
    const [users, profiles, grants] = await Promise.all([accessStore.listUsers(), accessStore.listProfiles(), accessStore.listGrants()]);
    const adminProfiles = new Set(
      profiles
        .filter((profile) => profile.active === true)
        .filter((profile) =>
          ['view', 'edit'].every((action) =>
            grants.some((g) => g.profileId === profile.id && g.module === 'access-profiles' && g.action === action),
          ),
        )
        .map((profile) => profile.id),
    );
    if (!users.some((user) => user.id !== userId && user.active === true && user.profileIds.some((id) => adminProfiles.has(id)))) {
      throw new ValidationError('last-administrator', 'Pelo menos um usuário ativo precisa administrar os grupos.');
    }
  }

  function requireEmailSender() {
    if (!emailSender) {
      throw new PendingDecisionError(
        'email-unavailable',
        'Criar usuário está indisponível neste ambiente: o envio de e-mail do TI ainda não foi ligado (D53), e o acesso vai por e-mail.',
        'D53',
      );
    }
  }

  async function requireUser(userId) {
    const user = typeof userId === 'string' ? await accessStore.getUser(userId) : null;
    if (!user) throw new NotFoundError();
    return user;
  }

  return Object.freeze({
    /** Lista no grid padrão (F38), em memória (até 25 usuários, D53). */
    async list(identity, entries) {
      await authorizer.ensure(identity, MODULE, 'view');
      const users = await accessStore.listUsers();
      const rows = [];
      for (const user of users) {
        const account = await credentials.findAccount(user.id);
        if (!account) continue;
        const collaborator = account.collaboratorId ? await collaborators.findById(account.collaboratorId) : null;
        rows.push({
          id: user.id,
          login: account.login,
          groups: (await groupsOf(user.profileIds)).map((profile) => profile.code).join(', '),
          collaborator: collaboratorLabel(collaborator),
          password: account.mustChangePassword ? 'temporary' : 'final',
          status: user.active ? 'active' : 'inactive',
        });
      }

      const columns = USER_GRID.columns;
      const query = parseGridQuery(entries, columns, { defaultSort: USER_GRID.defaultSort });
      return {
        columns,
        rows: pageOf(rows, { ...query, fields: columns.map((column) => column.field) }).map((row) => projectRow(row, columns)),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(rows, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canCreate: await authorizer.can(identity, MODULE, 'create'),
      };
    },

    /** Detalhe; o CPF do colaborador vinculado sai mascarado para quem não tem "CPF do colaborador × ver" (P-83). */
    async get(identity, userId) {
      await authorizer.ensure(identity, MODULE, 'view');
      const user = await requireUser(userId);
      const account = await credentials.findAccount(userId);
      if (!account) throw new NotFoundError();
      const collaborator = account.collaboratorId ? await collaborators.findById(account.collaboratorId) : null;
      const seesCpf = await authorizer.can(identity, CPF_PERMISSION.module, CPF_PERMISSION.action);
      return {
        user,
        login: account.login,
        groups: await groupsOf(user.profileIds),
        temporaryPassword: account.mustChangePassword === true,
        collaborator: collaborator
          ? {
              id: collaborator.id,
              name: collaborator.name ?? null,
              registration: collaborator.registration,
              companyCode: collaborator.companyCode ?? null,
              cpf: collaborator.cpf ? (seesCpf ? formatCpf(collaborator.cpf) : maskCpf(collaborator.cpf)) : null,
            }
          : null,
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
        // 1.1-A8: reenviar o e-mail de acesso — quem edita usuários, usuário ativo com o 1º acesso pendente
        canResendAccess:
          emailSender !== null && // revisão: sem o envio de e-mail ligado (D53) o botão não aparece
          user.active === true &&
          account.mustChangePassword === true &&
          (await authorizer.can(identity, MODULE, 'edit')),
      };
    },

    /**
     * 1.1-A8 (T-05, Q-T7; U-1 a U-3) — reenvia o e-mail de acesso com uma senha provisória NOVA (a anterior deixa de valer).
     * Direto, sem a fila (decisão do Bruno, 20/10: reentrega do acesso já aprovado, como o "esqueci a senha"), com a trilha
     * (quem, quando, para quem; nunca a senha). Só usuário ativo com o 1º acesso pendente. Senha, sessão, trilha e envio numa
     * transação: se o envio falhar, nada muda.
     */
    async resendAccess(identity, userId, correlationId) {
      await authorizer.ensure(identity, MODULE, 'edit');
      if (!emailSender) {
        throw new PendingDecisionError(
          'email-unavailable',
          'Reenviar o e-mail de acesso está indisponível neste ambiente: o envio de e-mail do TI ainda não foi ligado (D53).',
          'D53',
        );
      }

      /** Ativo e com o 1º acesso pendente — conferido antes e de novo dentro da transação (revisão: corrida com a troca de senha). */
      const eligible = async () => {
        const user = await requireUser(userId);
        const account = await credentials.findAccount(userId);
        if (!account) throw new NotFoundError();
        if (user.active !== true) {
          throw new ValidationError('inactive-user', 'O usuário está inativo: reative-o antes de reenviar o acesso.');
        }

        if (account.mustChangePassword !== true) {
          throw new ValidationError('not-first-access', 'Este usuário já tem senha própria: ele usa "Esqueci a senha" na tela de entrada.');
        }

        return account;
      };
      await eligible();

      // Limite de 1 minuto (U-3): a vaga é reservada já (antes do hash e da transação) e devolvida se algo falhar.
      const at = now();
      if (lastResend.has(userId) && at - lastResend.get(userId) < RESEND_INTERVAL_MS) {
        throw new ValidationError(
          'resend-too-soon',
          'O e-mail de acesso deste usuário acabou de ser reenviado. Espere 1 minuto para reenviar de novo.',
        );
      }

      const previousResend = lastResend.get(userId);
      lastResend.set(userId, at);
      const temporary = generateTemporaryPassword(randomInt);
      const expiresAt = new Date(clock().getTime() + TEMPORARY_PASSWORD_HOURS * 3_600_000).toISOString();
      let login = null;
      const work = async () => {
        const account = await eligible(); // de novo, dentro da transação
        login = account.login;
        const hash = await hashPassword(temporary);
        await credentials.setPassword(userId, {
          passwordHash: hash,
          passwordHistory: [],
          passwordChangedAt: null,
          mustChangePassword: true,
          temporaryPasswordExpiresAt: expiresAt,
        });
        await credentials.bumpSessionVersion(userId); // sessão aberta com a provisória antiga cai
        await audit.record({
          actorUserId: identity.userId,
          operation: 'update',
          entityType: 'user',
          entityId: userId,
          before: { mustChangePassword: true, temporaryPasswordExpiresAt: account.temporaryPasswordExpiresAt ?? null },
          after: { mustChangePassword: true, temporaryPasswordExpiresAt: expiresAt, password: 'provisória nova reenviada por e-mail' },
          correlationId,
          // U-1: exceção explícita à dupla checagem (D10), decidida pelo Bruno em 20/10 — não é "aplicada direto" pelo portão
          context: { actorLogin: identity.login, origin: 'resend-access', exception: 'U-1' },
        });
        // Hoje o envio é um registro na caixa de saída (na mesma transação). A7: a entrega real sai DEPOIS do commit.
        // revisão da A7: o e-mail antigo ainda não entregue (senha que deixou de valer) não sai mais
        await emailSender.supersede?.(account.login, ['acesso', 'reenvio-acesso']);
        await emailSender.send(accessEmail(account.login, temporary, { resend: true }));
      };
      try {
        if (transaction) await transaction(work);
        else await work();
      } catch (error) {
        if (previousResend === undefined) lastResend.delete(userId);
        else lastResend.set(userId, previousResend);
        throw error;
      }

      return { id: userId, login, expiresAt };
    },

    /** QA da A11 (Bruno, 22/10): o formulário "Novo usuário" avisa e desabilita o envio quando o e-mail não está ligado (D53). */
    emailAvailable: () => emailSender !== null,

    /** Grupos ativos que podem ser escolhidos ao criar o usuário. */
    async groupOptions(identity) {
      await authorizer.ensure(identity, MODULE, 'create');
      return (await accessStore.listProfiles()).filter((profile) => profile.active === true).sort((a, b) => a.code.localeCompare(b.code));
    },

    /** Criar usuário (L1): vira pedido; aprovado, nasce com senha provisória enviada por e-mail (L3). */
    async create(identity, { email, profileIds, collaboratorId }, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'create');
      requireEmailSender();
      const login = normalizeLogin(email);
      const errors = [];
      if (login === '') errors.push({ field: 'email', code: 'required', message: 'Informe o e-mail corporativo.' });
      // E-SEC-1: o e-mail vira destinatário da senha provisória — sem espaço nem ( ) ; " < > , (mailbox.js)
      else if (login.length > LOGIN_MAX_LENGTH || !isMailbox(login)) {
        errors.push({
          field: 'email',
          code: 'invalid-email',
          message: 'Informe um e-mail válido (ex.: nome@empresa.com.br), sem espaço nem os caracteres ( ) ; " < > ,',
        });
      } else if (await credentials.findByLogin(login)) {
        errors.push({ field: 'email', code: 'duplicate-login', message: 'Já existe um usuário com este e-mail.' });
      }

      const ids = Array.isArray(profileIds) ? [...new Set(profileIds.filter((id) => typeof id === 'string'))] : [];
      const groups = ids.length > 0 ? (await accessStore.getProfiles(ids)).filter((profile) => profile.active === true) : [];
      if (ids.length === 0 || groups.length !== ids.length) {
        errors.push({ field: 'grupos', code: 'invalid-groups', message: 'Escolha pelo menos um grupo ativo.' });
      }

      let collaborator = null;
      try {
        collaborator = await requireCollaboratorToLink(collaboratorId, null);
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        errors.push({ field: 'colaborador', code: error.code, message: error.message });
      }

      if (errors.length > 0) throw new ValidationError(errors[0].code, errors[0].message, { field: errors[0].field, errors });

      const after = {
        login,
        groups: groups.map((profile) => profile.code).sort(),
        active: true,
        collaborator: collaboratorLabel(collaborator),
      };
      const id = newId();
      return write(
        identity,
        {
          operation: 'create',
          entityId: approval ? id : null,
          correlationId,
          approval,
          proposal: {
            label: `Novo usuário ${login}`,
            lockKey: `user-login:${login}`,
            before: null,
            after,
            routing: await routingFor(ids),
            replay: { action: 'create', args: { email: login, profileIds: ids, collaboratorId: collaborator?.id ?? null } },
          },
        },
        async () => {
          const temporary = generateTemporaryPassword(randomInt);
          const hash = await hashPassword(temporary);
          await accessStore.saveUser({ id, active: true, profileIds: ids });
          await credentials.setCredentials(id, login, hash);
          await credentials.setPassword(id, {
            passwordHash: hash,
            passwordHistory: [],
            passwordChangedAt: null,
            mustChangePassword: true,
            temporaryPasswordExpiresAt: new Date(clock().getTime() + TEMPORARY_PASSWORD_HOURS * 3_600_000).toISOString(),
          });
          if (collaborator) await credentials.setCollaborator(id, collaborator.id);
          await emailSender.send(accessEmail(login, temporary));
          return { before: null, after, result: { id } };
        },
      );
    },

    /** Inativar/reativar. Inativar derruba a sessão na próxima requisição; nunca deixa o sistema sem administrador. */
    async setActive(identity, userId, active, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const user = await requireUser(userId);
      if (user.active === (active === true)) return { unchanged: true };
      if (active !== true) {
        if (userId === identity.userId) throw new ValidationError('self-deactivate', 'Você não pode inativar o seu próprio usuário.');
        await assertAdministratorRemains(userId);
      }

      const account = await credentials.findAccount(userId);
      const before = await snapshotOf(user, account);
      const after = { ...before, active: active === true };
      return write(
        identity,
        {
          operation: 'update',
          entityId: userId,
          correlationId,
          approval,
          proposal: {
            label: `${active === true ? 'Reativar' : 'Inativar'} o usuário ${account?.login ?? ''}`.trim(),
            lockKey: `user:${userId}`,
            before,
            after,
            routing: await routingFor(user.profileIds),
            replay: { action: 'setActive', args: { userId, active: active === true } },
          },
        },
        async () => {
          if (active !== true) await assertAdministratorRemains(userId); // refeita na transação (concorrência)
          await accessStore.saveUser({ ...user, active: active === true });
          await credentials.bumpSessionVersion(userId); // inativo: a sessão cai na próxima requisição
          return { before, after, result: { id: userId } };
        },
      );
    },

    /** Trocar (ou tirar, null) o vínculo ao colaborador (L8). */
    async setCollaborator(identity, userId, collaboratorId, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const user = await requireUser(userId);
      const account = await credentials.findAccount(userId);
      if (!account) throw new NotFoundError();
      const collaborator = await requireCollaboratorToLink(collaboratorId, userId);
      if ((account.collaboratorId ?? null) === (collaborator?.id ?? null)) return { unchanged: true };
      const before = await snapshotOf(user, account);
      const after = { ...before, collaborator: collaboratorLabel(collaborator) };
      return write(
        identity,
        {
          operation: 'update',
          entityId: userId,
          correlationId,
          approval,
          proposal: {
            label: `Vínculo do usuário ${account.login}`,
            lockKey: `user:${userId}`,
            before,
            after,
            routing: await routingFor(user.profileIds),
            replay: { action: 'setCollaborator', args: { userId, collaboratorId: collaborator?.id ?? null } },
          },
        },
        async () => {
          await credentials.setCollaborator(userId, collaborator?.id ?? null);
          return { before, after, result: { id: userId } };
        },
      );
    },
  });
}

/** [DECISÃO TÉCNICA DE SEGURANÇA] 1.1-A8 (U-3): um reenvio do e-mail de acesso por usuário a cada 1 minuto. */
export const RESEND_INTERVAL_MS = 60_000;

/** Executor da fila (b1): reaplica a ação aprovada como quem gerou. */
export const userAdminExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  const options = { approval };
  if (action === 'create') return service.create(identity, args, request.correlationId, options);
  if (action === 'setActive') return service.setActive(identity, args.userId, args.active, request.correlationId, options);
  if (action === 'setCollaborator')
    return service.setCollaborator(identity, args.userId, args.collaboratorId, request.correlationId, options);
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
