// F35 — Dados iniciais (seed). Grupos de usuários (v2.4; antes "perfis") e permissões são DADOS: podem ser alterados
// sem mudar código. Por dentro, os nomes técnicos continuam "profile" (a trilha de auditoria não muda).
// Cada permissão cita a origem. O que não tem texto na baseline não recebe seed (P-21, P-40).

/**
 * Identidade técnica ESTÁVEL dos perfis oficiais da baseline (F35 [DEF]). Não é o texto visível do perfil:
 * é gravada só pelo seed, é imutável e nenhum perfil criado pela aplicação a recebe. Não é enum de perfis:
 * perfis continuam dinâmicos; a systemKey só identifica os oficiais quando a baseline nomeia um deles numa regra.
 */
export const SYSTEM_PROFILE_KEYS = Object.freeze({
  admin: 'system:admin',
  rh: 'system:rh',
  dp: 'system:dp',
  gestor: 'system:gestor',
  diretoria: 'system:diretoria',
  gestorArea: 'system:gestor-area',
  visualizaSalario: 'system:visualiza-salario',
  seguranca: 'system:seguranca',
  gestaoPessoas: 'system:gestao-pessoas',
  /** Grupo oficial retirado (P-88): não é mais criado; num banco que já o tem, é inativado, nunca apagado. */
  colaborador: 'system:colaborador',
});

/** Identidades técnicas de grupos oficiais retirados (P-88). */
export const RETIRED_PROFILE_KEYS = Object.freeze([SYSTEM_PROFILE_KEYS.colaborador]);

/**
 * Grupos que nasceram de decisão do Tadeu em 10/12, não da especificação: a tela Grupos mostra o tipo "Decisão do Tadeu, 10/12"
 * (Bruno, 14/12). Continuam com identidade técnica (as regras os acham pela systemKey, nunca pelo texto).
 */
export const TADEU_10_12_PROFILE_KEYS = Object.freeze([
  SYSTEM_PROFILE_KEYS.visualizaSalario,
  SYSTEM_PROFILE_KEYS.seguranca,
  SYSTEM_PROFILE_KEYS.gestaoPessoas,
]);

/** Tipo do grupo, em texto de tela (lista, CSV e detalhe). */
export const PROFILE_KINDS = Object.freeze({
  official: 'Oficial (da especificação)',
  tadeu: 'Decisão do Tadeu, 10/12',
  custom: 'Criado na aplicação',
});
export const profileKind = (systemKey) => (!systemKey ? 'custom' : TADEU_10_12_PROFILE_KEYS.includes(systemKey) ? 'tadeu' : 'official');

/**
 * Grupos iniciais (v2.4 35: ADMIN, RH, DP, GESTOR e DIRETORIA [PROPOSTA]; GESTOR DE ÁREA: S7 [DEF], D58). VISUALIZA SALÁRIO
 * (AG-6, aprovado pelo Tadeu em 10/12), SEGURANÇA (Tadeu, 10/12: só ver e exportar "Presentes agora") e GESTÃO DE PESSOAS —
 * TADEU E AAV (Tadeu, 10/12: "Tadeu e AAV veem tudo de todos" no ponto e nas ausências; grupo próprio, Bruno, 14/12).
 */
export const INITIAL_PROFILES = Object.freeze([
  { systemKey: SYSTEM_PROFILE_KEYS.admin, code: 'ADMIN', name: 'Administrador' },
  { systemKey: SYSTEM_PROFILE_KEYS.rh, code: 'RH', name: 'Recursos Humanos' },
  { systemKey: SYSTEM_PROFILE_KEYS.dp, code: 'DP', name: 'Departamento Pessoal' },
  { systemKey: SYSTEM_PROFILE_KEYS.gestor, code: 'GESTOR', name: 'Gestor' },
  { systemKey: SYSTEM_PROFILE_KEYS.diretoria, code: 'DIRETORIA', name: 'Diretoria' },
  { systemKey: SYSTEM_PROFILE_KEYS.gestorArea, code: 'GESTOR_AREA', name: 'Gestor de área' },
  { systemKey: SYSTEM_PROFILE_KEYS.visualizaSalario, code: 'VISUALIZA_SALARIO', name: 'Visualiza salário' },
  { systemKey: SYSTEM_PROFILE_KEYS.seguranca, code: 'SEGURANCA', name: 'Segurança' },
  { systemKey: SYSTEM_PROFILE_KEYS.gestaoPessoas, code: 'GESTAO_PESSOAS', name: 'Gestão de pessoas — Tadeu e AAV' },
]);

const grants = (profile, module, actions, origin) => actions.map((action) => ({ profile, module, action, origin }));

/** Permissões iniciais com origem. */
export const INITIAL_GRANTS = Object.freeze([
  // [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (P-40): alguém precisa administrar os perfis; a baseline não diz quem.
  ...grants('ADMIN', 'access-profiles', ['view', 'create', 'edit'], '[ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-40'),
  // F-07/P-64 [DECISÃO PROVISÓRIA do Bruno, 09/10/2026]: todo grid tem CSV; o da lista de perfis, só o ADMIN exporta.
  ...grants('ADMIN', 'access-profiles', ['export'], 'F-07; P-64 (provisória)'),
  // F36: "Parametrização pelo RH".
  ...grants('RH', 'parameters', ['view', 'edit'], 'F36'),
  // F39 [DEF]: "o DP cadastra, edita e desliga o colaborador". Desligar = editar: [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-39.
  // 1.1-A1 (T-11, Q-T1): o RH gera o cadastro (incluir e alterar) e o DP aprova; o DP gera o desligamento.
  ...grants('DP', 'collaborators', ['view'], 'F39'),
  ...grants('RH', 'collaborators', ['create', 'edit'], 'T-11; Q-T1 (Tadeu/Bruno, 19/10)'),
  ...grants('DP', 'approvals-dp', ['approve'], 'T-11; Q-T1'),
  ...grants('DP', 'collaborator-termination', ['create'], 'Q-T1 (desligamento segue a v2.4)'),
  // 1.1-A1 (Q-T2): o Gestor consulta os colaboradores dos centros de custo dele.
  ...grants('GESTOR', 'collaborators-team', ['view'], 'Q-T2 (Bruno, 19/10)'),
  // F38/P-51 [DECISÃO PROVISÓRIA até o organograma (1.1)]: ADMIN e RH também veem a lista de colaboradores (o DP já vê, F39).
  ...grants('ADMIN', 'collaborators', ['view'], 'P-51 (provisória)'),
  ...grants('RH', 'collaborators', ['view'], 'P-51 (provisória)'),
  // P-83 [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (b2): DP e RH veem o CPF sem máscara (o DP cadastra; o RH aprova dados pessoais, A2).
  ...grants('DP', 'collaborator-cpf', ['view'], 'P-83 (assunção)'),
  ...grants('RH', 'collaborator-cpf', ['view'], 'P-83 (assunção)'),
  // F-07/P-56 [DECISÃO PROVISÓRIA até decisão do Tadeu/RH]: só o DP exporta o CSV de colaboradores.
  ...grants('DP', 'collaborators', ['export'], 'F-07; P-56 (provisória)'),
  // F37/P-40 [DECISÃO PROVISÓRIA do Bruno, pendente do Tadeu]: ADMIN e DP veem a trilha (histórico de alterações).
  ...grants('ADMIN', 'audit', ['view'], 'P-40 (provisória)'),
  ...grants('DP', 'audit', ['view'], 'P-40 (provisória)'),
  // F40 [DEF]: "gravação só depois da conferência do DP"; backlog 0.7/0.8 (piloto Meire).
  // 1.1-A1 (Q-T1): a carga inicial é importada pelo RH e o lote é aprovado pelo DP.
  ...grants('DP', 'imports', ['view'], 'F40'),
  // b4 (6.8 C7 [DEF]): a Meire (DP) gera e a Ivonilda (RH) confere e aprova; e o contrário. Ninguém aprova o próprio arquivo.
  ...grants('DP', 'imports', ['approve'], '6.8 C7; Q-T1'),
  ...grants('RH', 'imports', ['view', 'create'], '6.8 C7; Q-T1'),
  // F41 [DEF]: o DP carrega os XML e vê as divergências. (Salário do S-1200: regra própria, não permissão — ver catalog.js.)
  ...grants('DP', 'esocial', ['view', 'create'], 'F41'),
  // P-85 [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (b6): a DIRETORIA vê a lista de colaboradores (CPF mascarado), sem exportar.
  ...grants('DIRETORIA', 'collaborators', ['view'], 'P-85 (assunção)'),
  // S7/S8 [DEF], mapeamento P-86 (assunção, b6): GESTOR DE ÁREA vê os dados do DP e, temporariamente, os do RH. Não
  // administra grupos. NSI-360 (Tadeu, 28/12/2026; LGPD): o grupo Gestor de área NUNCA recebe permissão de ver salário
  // (forbidden-grants.js e trigger da migração 20261230090000_salario_sem_gestor_area).
  ...grants('GESTOR_AREA', 'collaborators', ['view'], 'S7; P-86'),
  ...grants('GESTOR_AREA', 'audit', ['view'], 'S7; P-86'),
  ...grants('GESTOR_AREA', 'imports', ['view'], 'S7; P-86'),
  ...grants('GESTOR_AREA', 'esocial', ['view'], 'S7; P-86'),
  ...grants('GESTOR_AREA', 'parameters', ['view'], 'S8 (temporário); P-86'),
  // b1 (D51, A2): o RH aprova "o resto" (dados cadastrais e pessoais) e o que não tem gestor de centro de custo (A3).
  ...grants('RH', 'approvals-hr', ['approve'], 'D51; A2; A3'),
  // Decisões do Tadeu de 19/10 (seção I): RH e DP exportam a lista de colaboradores (T-13, antes só o DP, P-56); o RH consulta
  // o histórico dos colaboradores (T-15, P-111) — "Auditoria × ver" hoje só libera históricos (não há tela geral da trilha).
  ...grants('RH', 'collaborators', ['export'], 'T-13 (Tadeu, 19/10)'),
  ...grants('RH', 'audit', ['view'], 'T-15; P-111 (Tadeu, 19/10)'),
  // P-93 [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (b1): acesso sensível (S5, S9 — proposta: AAV) aprovado pela DIRETORIA.
  ...grants('DIRETORIA', 'approvals-access', ['approve'], 'S5; S9; P-93 (assunção)'),
  // P-127 [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (1.1-C; A7 "Dono: RH, com o DP"): o RH mantém o gestor por centro de custo, além
  // do ADMIN, que já mantinha (P-89); DP e Gestor de área veem. Outra pessoa do RH aprova (P-94).
  ...grants('ADMIN', 'cost-center-managers', ['view', 'edit'], 'P-89; P-127 (assunção)'),
  ...grants('RH', 'cost-center-managers', ['view', 'edit', 'export'], 'A7; P-127 (assunção)'),
  ...grants('DP', 'cost-center-managers', ['view', 'export'], 'A7; P-127 (assunção)'),
  ...grants('GESTOR_AREA', 'cost-center-managers', ['view'], 'S7; P-127 (assunção)'),
  // b5 (L1 [DEF]: "O TI cria o login"): o ADMIN (TI) mantém os usuários; o RH e o DP não criam login.
  ...grants('ADMIN', 'users', ['view', 'create', 'edit'], 'L1'),
  // b5 (D53): caixa de saída de e-mails e data simulada, só desenvolvimento/teste, visíveis só ao ADMIN.
  ...grants('ADMIN', 'dev-tools', ['view'], 'D53 (dev/teste)'),
  // b7 (D56; P-103 [ASSUNÇÃO FUNCIONAL TEMPORÁRIA]): o ADMIN (TI) registra o que o encarregado decidiu; a DIRETORIA, onde
  // está o encarregado (Antonio Tadeu), confirma (aprova) e vê a trilha de acesso a dado restrito.
  ...grants('ADMIN', 'lgpd', ['view', 'edit'], 'D56; P-103'),
  ...grants('DIRETORIA', 'lgpd', ['view', 'approve'], 'D56; P-103'),
  // b8 (P-107 [DECISÃO NECESSÁRIA]; assunção provisória): o DP mantém as empresas do grupo (código × CNPJ); RH e ADMIN
  // consultam. Toda alteração passa pela dupla checagem (o RH aprova, D51).
  ...grants('DP', 'companies', ['view', 'edit'], 'D55; P-107'),
  ...grants('RH', 'companies', ['view'], 'D55; P-107'),
  ...grants('ADMIN', 'companies', ['view'], 'D55; P-107'),
  // 1.1-A (03; 7.1 "registro visível ao administrador"): quem vê a cópia, exporta e sincroniza — P-124 (assunção).
  ...grants('ADMIN', 'cost-centers', ['view'], 'P-124 (assunção)'),
  ...grants('RH', 'cost-centers', ['view', 'export'], 'P-124 (assunção)'),
  ...grants('DP', 'cost-centers', ['view', 'export'], 'P-124 (assunção)'),
  ...grants('DIRETORIA', 'cost-centers', ['view'], 'P-124 (assunção)'),
  ...grants('GESTOR_AREA', 'cost-centers', ['view'], 'S7; P-124 (assunção)'),
  ...grants('ADMIN', 'cost-center-sync', ['view', 'create'], '7.1; P-124 (assunção)'),
  // 1.1-F1 (AA-15, Bruno 28/10): o ADMIN mantém a lista "Aguardando"; a DIRETORIA aprova (QA da F1: o mesmo conjunto
  // pedido pela tela Grupos no banco já semeado — ADMIN ver + editar, DIRETORIA ver + aprovar).
  ...grants('ADMIN', 'awaiting-items', ['view', 'edit'], 'AA-15; QA da F1 (ADMIN mantém)'),
  ...grants('DIRETORIA', 'awaiting-items', ['view', 'approve'], 'AA-15; QA da F1 (Diretoria aprova)'),
  // 1.1-B (36; C1 "o RH mantém"): cadastros do RH — P-125 (assunção). Gestor de área vê (S8, visão temporária de RH).
  ...['regime-tags', 'holidays', 'effect-types'].flatMap((module) => [
    ...grants('RH', module, ['view', 'edit', 'export'], 'C1; P-125 (assunção)'),
    ...grants('DP', module, ['view', 'export'], 'P-125 (assunção)'),
    ...grants('GESTOR_AREA', module, ['view'], 'S8; P-125 (assunção)'),
  ]),
  // 1.1-C4.2 (45; 6.4 "o RH abre a campanha; o gestor preenche a sua equipe; o diretor aprova"; Q-C4-1: o grupo Diretoria).
  ...grants('RH', 'holiday-bridge', ['view', 'create', 'export'], '45 (6.4)'),
  ...grants('DIRETORIA', 'holiday-bridge', ['view', 'export'], '45 (6.4); Q-C4-1'),
  ...grants('ADMIN', 'holiday-bridge', ['view'], '45 (6.4: o ADMIN parametriza)'),
  ...grants('GESTOR', 'holiday-bridge-forms', ['edit'], '45 (6.4: o gestor preenche a sua equipe)'),
  ...grants('DIRETORIA', 'approvals-board', ['approve'], '45 (6.4, passo 5); Q-C4-1'),
  ...grants('ADMIN', 'org-chart-provisional', ['edit'], 'Organograma provisório (Tadeu, 26/11): o ADMIN pede; a Diretoria aprova'),
  // 1.1-C4 parte 3 (47; 6.5 PC1 "o gestor atribui; quando não puder, o RH atribui"; P3-Q3 o RH aprova). Quem vê todas:
  // [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] RH, DP e ADMIN, como o registro de gestores (P-127).
  ...grants('GESTOR', 'manager-delegations', ['create'], '47 (6.5 PC1)'),
  ...grants('GESTOR_AREA', 'manager-delegations', ['create'], '47 (6.5 PC1): o gestor registrado de outro grupo'),
  ...grants('RH', 'manager-delegations', ['view', 'edit', 'export'], '47 (6.5 PC1); P3-Q3'),
  ...grants('DP', 'manager-delegations', ['view', 'export'], 'P-127 (assunção)'),
  ...grants('ADMIN', 'manager-delegations', ['view'], 'P-127 (assunção)'),
  // 1.1-C4 parte 4 (9.1; 12.1: a Ivonilda, do RH, mantém a matriz). Quem vê: [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] como a
  // parametrização (DP, ADMIN e Gestor de área veem — S8) e a Diretoria (aprova a última etapa de vários processos).
  ...grants('RH', 'approval-matrix', ['view', 'edit', 'export'], '9.1; 12.1 (Ivonilda); ⚠️ 3'),
  ...grants('DP', 'approval-matrix', ['view', 'export'], '9.1 (assunção)'),
  ...grants('ADMIN', 'approval-matrix', ['view'], '9.1 (assunção)'),
  ...grants('DIRETORIA', 'approval-matrix', ['view'], '9.1 (assunção)'),
  ...grants('GESTOR_AREA', 'approval-matrix', ['view'], 'S8 (assunção)'),
  // 1.1-F8 (02): cargos e salários — P-131 (assunção): o RH mantém, o DP vê e exporta, o Gestor de área vê (S7/S8).
  ...grants('RH', 'job-titles', ['view', 'edit', 'export'], 'P-131 (assunção)'),
  ...grants('DP', 'job-titles', ['view', 'export'], 'P-131 (assunção)'),
  ...grants('GESTOR_AREA', 'job-titles', ['view'], 'S8; P-131 (assunção)'),
  // 1.1-D (01, G10 [DEF]): o organograma geral é visível a todos os grupos.
  ...['ADMIN', 'RH', 'DP', 'GESTOR', 'DIRETORIA', 'GESTOR_AREA'].flatMap((profile) => grants(profile, 'org-chart', ['view'], 'G10')),
  // "Salário × ver" (S1). Q-T4 (decisão do Tadeu, 19/10): alcance total para RH, DP, Diretoria e Administrador.
  // AG-6 (Tadeu, 16/11/2026; substitui a T-16): ver salário NÃO vem de estar no grupo Gestor. O seed não dá "Salário da minha
  // equipe × ver" ao Gestor; quem vê o salário da equipe entra no grupo próprio "Visualiza salário" (aprovado pelo Tadeu em
  // 10/12). Alcance (P-153: só a equipe ou todos) [A CONFIRMAR COM O TADEU]: por ora só a equipe, como o gestor tinha (T-16).
  ...grants('VISUALIZA_SALARIO', 'salary-team', ['view'], 'AG-6 (Tadeu, 16/11 e 10/12); P-153 [A CONFIRMAR]'),
  ...['RH', 'DP', 'DIRETORIA', 'ADMIN'].flatMap((profile) => grants(profile, 'salary', ['view'], 'Q-T4; T-03 (Tadeu, 19/10)')),
  // 1.1-A10 (Q2, Bruno 19/10): o DP mantém o DE → PARA; o RH vê (e aprova pela fila, etapa RH).
  ...grants('DP', 'cost-center-mapping', ['view', 'edit', 'export'], 'Q2 (Bruno, 19/10)'),
  ...grants('RH', 'cost-center-mapping', ['view', 'export'], 'Q2 (Bruno, 19/10)'),
  // 1.1-A9 (P-118: "alerta para o RH trocar"; T-08): as pendências da Central — [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] o RH.
  ...grants('DP', 'personnel-cost', ['view', 'create', 'edit', 'approve'], 'AA-18 (Bruno, 12/11)'),
  ...grants('ADMIN', 'personnel-cost', ['view', 'create'], 'AA-18 (Bruno, 12/11)'),
  ...grants('DP', 'personnel-cost-individual', ['view', 'export'], 'AA-18 (Bruno, 12/11)'),
  // AA-18 DECIDIDA (Diretoria, 12/11/2026; informada por Bruno Novais): a visão individual fica com o DP e a DIRETORIA; a
  // DIRETORIA só consulta (ver), sem importar, de/para, aprovar nem exportar. O ADMIN fica só com a conferência agregada.
  ...grants('DIRETORIA', 'personnel-cost', ['view'], 'AA-18 (Diretoria, 12/11)'),
  ...grants('DIRETORIA', 'personnel-cost-individual', ['view'], 'AA-18 (Diretoria, 12/11)'),
  ...grants('RH', 'pending-items', ['view', 'export'], 'P-118; T-08 (assunção: o RH troca o centro de custo, T-11)'),
  // Ponto (Bruno, 11/12): "Dispensado de registro de ponto" editável só por RH e DP. Na homologação, pela tela Grupos.
  ...['RH', 'DP'].flatMap((profile) => grants(profile, 'time-clock-exemption', ['edit'], 'Bruno, 11/12 (dispensa de registro de ponto)')),
  // Tadeu, 10/12 (P-151, ON2-9): ponto e atestado — o gestor vê tudo do próprio departamento (os centros de custo de que é
  // gestor); RH, DP, Tadeu e AAV veem tudo de todos. Tadeu e AAV = grupo próprio "Gestão de pessoas — Tadeu e AAV" (Bruno,
  // 14/12; a Diretoria não recebe). Só VER: quem pede ausência e quem justifica o ponto seguem a ON2-11 e a ON2-13.
  ...['RH', 'DP', 'GESTAO_PESSOAS'].flatMap((profile) => [
    ...grants(profile, 'time-records', ['view'], 'P-151 (Tadeu, 10/12)'),
    ...grants(profile, 'absences', ['view'], 'P-151; ON2-9 (Tadeu, 10/12)'),
  ]),
  ...grants('GESTOR', 'time-records-team', ['view'], 'P-151 (Tadeu, 10/12)'),
  ...grants('GESTOR', 'absences-team', ['view'], 'P-151; ON2-9 (Tadeu, 10/12)'),
  // Exceção provisória [A CONFIRMAR COM O TADEU]: o CID e o anexo do atestado, só RH e DP.
  ...['RH', 'DP'].flatMap((profile) => grants(profile, 'absence-medical', ['view'], 'ON2-9 (Tadeu, 10/12) [A CONFIRMAR]')),
  // Tadeu, 10/12 (ON3-4): exportam "Presentes agora" RH, DP, Tadeu e AAV (Gestão de pessoas) e Segurança; cada exportação
  // fica na auditoria. O grupo Segurança só vê e exporta essa lista.
  ...['RH', 'DP', 'GESTAO_PESSOAS', 'SEGURANCA'].flatMap((profile) =>
    grants(profile, 'presence-now', ['view', 'export'], 'ON3-4 (Tadeu, 10/12)'),
  ),
  // AO-2 (Bruno, 16/12, NSI-12): "Leitura do RHiD" — RH e DP veem; "Ler agora" só o DP (dono do ponto, AM-7). Num banco já
  // existente, pela migração 20261216090000_leitura_rhid_grupos.
  ...grants('RH', 'rhid-reading', ['view'], 'AO-2 (Bruno, 16/12)'),
  ...grants('DP', 'rhid-reading', ['view', 'create'], 'AO-2 (Bruno, 16/12)'),
  // NSI-364 (pedido do Tadeu, 28/12): "E-mails enviados" — o RH vê o que não saiu; o ADMIN (TI) também. Num banco já existente,
  // pela migração 20261228090000_situacao_emails_grupos.
  ...grants('RH', 'email-status', ['view'], 'NSI-364 (Tadeu, 28/12)'),
  ...grants('ADMIN', 'email-status', ['view'], 'NSI-364 (Tadeu, 28/12)'),
]);

/**
 * Permissões iniciais RETIRADAS por decisão posterior. O seed fictício (desenvolvimento e teste) as tira dos grupos oficiais
 * de um banco já semeado; na homologação e em produção, a retirada é pela tela Grupos (dupla checagem).
 */
export const RETIRED_INITIAL_GRANTS = Object.freeze([
  ...grants('DP', 'collaborators', ['create', 'edit'], 'T-11; Q-T1 (Tadeu/Bruno, 19/10): o cadastro é do RH'),
  ...grants('DP', 'imports', ['create'], 'Q-T1: a carga é importada pelo RH'),
  ...grants('RH', 'imports', ['approve'], 'Q-T1: o lote é aprovado pelo DP'),
  ...grants('GESTOR_AREA', 'collaborator-cpf', ['view'], 'P-86 (Tadeu, 20/10): o Gestor de área vê só parte do CPF'),
  ...grants('GESTOR', 'salary-team', ['view'], 'AG-6 (Tadeu, 16/11 e 10/12): salário pelo grupo Visualiza salário'),
  // Bruno, 14/12: a Diretoria volta ao que era; Tadeu e AAV veem ponto, ausências e "Presentes agora" pelo grupo próprio.
  ...grants('DIRETORIA', 'time-records', ['view'], 'Bruno, 14/12: grupo Gestão de pessoas'),
  ...grants('DIRETORIA', 'absences', ['view'], 'Bruno, 14/12: grupo Gestão de pessoas'),
  ...grants('DIRETORIA', 'presence-now', ['view', 'export'], 'Bruno, 14/12: grupo Gestão de pessoas'),
]);

/**
 * Grava o seed num repositório de acesso vazio.
 * @param {{ listProfiles(): Promise<object[]>, insertProfile(profile: object): Promise<void>, addGrant(grant: object): Promise<void> }} store
 * @param {() => string} newId
 */
export async function applyInitialAccessSeed(store, newId) {
  // Só em repositório vazio: reaplicar criaria um segundo perfil "oficial" com a mesma identidade técnica.
  if ((await store.listProfiles()).length > 0) {
    throw new Error('Seed de acesso só pode ser aplicado em repositório sem perfis.');
  }

  const idsByCode = new Map();
  for (const profile of INITIAL_PROFILES) {
    const id = newId();
    idsByCode.set(profile.code, id);
    await store.insertProfile({ id, systemKey: profile.systemKey, code: profile.code, name: profile.name, active: true, version: 1 });
  }

  for (const grant of INITIAL_GRANTS) {
    await store.addGrant({ profileId: idsByCode.get(grant.profile), module: grant.module, action: grant.action });
  }

  return idsByCode;
}
