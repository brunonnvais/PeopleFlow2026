// F35 — Catálogo de ações e módulos protegidos. Grupos de usuários (v2.4; antes "perfis") NÃO estão aqui: grupos são
// dados (seed + cadastro). Por dentro, o módulo dos grupos continua "access-profiles" (a trilha de auditoria não muda).
// Nova funcionalidade protegida = novo módulo aqui + authorizer.ensure no caso de uso.

/** Ações oficiais da matriz (F35 [DEF]). */
export const ACTIONS = Object.freeze({
  view: 'Ver',
  create: 'Criar',
  edit: 'Editar',
  approve: 'Aprovar',
  delete: 'Excluir',
  export: 'Exportar',
});

/**
 * Módulos protegidos da entrega 1.0. [DECISÃO TÉCNICA] um módulo por funcionalidade; dado sensível com módulo próprio.
 * actions: as ações que algum caso de uso USA de fato (a matriz da tela de perfis mostra só essas — F35, aprovado em
 * 09/10/2026). Uma ação nova entra aqui junto com o caso de uso que passar a usá-la.
 */
export const MODULES = Object.freeze({
  'access-profiles': Object.freeze({
    label: 'Grupos de usuários',
    feature: 'F35',
    actions: Object.freeze(['view', 'create', 'edit', 'export']),
  }),
  // b5 (L1 [DEF]): o TI cria os logins; criar/inativar/vincular passam pela fila (P-97).
  users: Object.freeze({ label: 'Usuários', feature: 'F35', actions: Object.freeze(['view', 'create', 'edit']) }),
  // NSI-364 (pedido do Tadeu, 28/12): "E-mails enviados" — para quem, quando, tipo e se saiu (sem o texto). O RH vê o que não saiu.
  'email-status': Object.freeze({ label: 'Situação dos e-mails', feature: 'F35', actions: Object.freeze(['view']) }),
  // b5: caixa de saída de e-mails e data simulada — SÓ desenvolvimento e teste (a rota nem existe nos demais ambientes).
  'dev-tools': Object.freeze({ label: 'Ferramentas de teste (só desenvolvimento)', feature: 'F35', actions: Object.freeze(['view']) }),
  collaborators: Object.freeze({
    label: 'Cadastro de colaboradores',
    feature: 'F39',
    actions: Object.freeze(['view', 'create', 'edit', 'export']),
  }),
  // 1.1-A1 (T-11, Q-T1): desligamento é permissão própria — o DP gera o desligamento; o cadastro (criar/editar) é do RH.
  'collaborator-termination': Object.freeze({ label: 'Desligamento de colaborador', feature: 'F39', actions: Object.freeze(['create']) }),
  // 1.1-A1 (Q-T2): o Gestor vê só os colaboradores dos centros de custo de que é gestor (registro da entrega C).
  'collaborators-team': Object.freeze({ label: 'Colaboradores da minha equipe', feature: 'F39', actions: Object.freeze(['view']) }),
  // CPF sem máscara (v2.4, 39: "o CPF é guardado no cadastro, com acesso restrito"). Quem recebe: P-83 (assunção, b2).
  'collaborator-cpf': Object.freeze({
    label: 'CPF do colaborador',
    feature: 'F39',
    sensitive: true,
    sensitiveNote: 'Permissão sensível: mostra o CPF completo. Quem a recebe é provisório (P-83).',
    actions: Object.freeze(['view']),
  }),
  audit: Object.freeze({ label: 'Auditoria', feature: 'F37', actions: Object.freeze(['view']) }),
  // Ver valores sensíveis na leitura da trilha (antes/depois). [ASSUNÇÃO TÉCNICA TEMPORÁRIA]: quem recebe está em aberto (P-48, D25).
  'audit-sensitive': Object.freeze({
    label: 'Valores sensíveis da auditoria',
    feature: 'F37',
    sensitive: true,
    sensitiveNote: 'Permissão sensível: quem pode ver valores sensíveis ainda não foi definido (P-48).',
    actions: Object.freeze(['view']),
  }),
  // b1 (D10, D51; 6.9): quem aprova na fila. "O resto" (dados cadastrais e pessoais) → RH (A2); acesso sensível (pessoas em
  // grupo com salário, S5; Gestor de área, S9) → P-93. O gestor do centro de custo aprova pelo registro (P-89), sem permissão.
  'approvals-hr': Object.freeze({ label: 'Aprovações (RH)', feature: 'F37', actions: Object.freeze(['approve']) }),
  // 1.1-A1 (T-11): o cadastro iniciado pelo RH é aprovado pelo DP ("quem aprova é a outra área", Q-T1).
  'approvals-dp': Object.freeze({ label: 'Aprovações (DP)', feature: 'F37', actions: Object.freeze(['approve']) }),
  'approvals-access': Object.freeze({ label: 'Aprovações de acesso sensível', feature: 'F37', actions: Object.freeze(['approve']) }),
  // 1.1-C4.2 (45, passo 5; Q-C4-1): a etapa "Diretoria" da Central (na emenda: gestor → RH → Diretoria).
  'approvals-board': Object.freeze({ label: 'Aprovações (Diretoria)', feature: 'F32', actions: Object.freeze(['approve']) }),
  // 1.1-C4.2 (45): a campanha da emenda (o RH abre: criar; ver o andamento e o resumo; exportar o resumo) e o formulário do
  // gestor (preencher = editar; só o formulário que é dele).
  'holiday-bridge': Object.freeze({ label: 'Emenda de feriados', feature: 'F45', actions: Object.freeze(['view', 'create', 'export']) }),
  'holiday-bridge-forms': Object.freeze({ label: 'Formulário da emenda (gestor)', feature: 'F45', actions: Object.freeze(['edit']) }),
  // 1.1-A9 (P-118, T-08): a aba "Pendências" da Central provisória (centro de custo inativado, sem centro de custo).
  // 1.1-A10 (M-06): DE → PARA de centros de custo (Departamento do Alterdata → Vértice). O DP mantém, o RH aprova (Q2).
  'cost-center-mapping': Object.freeze({
    label: 'DE → PARA de centros de custo',
    feature: 'F03',
    actions: Object.freeze(['view', 'edit', 'export']),
  }),
  // 1.1-F1 (AA-15): a lista "Aguardando" (o que falta no sistema, de quem e de onde). O ADMIN mantém; outra pessoa aprova.
  'awaiting-items': Object.freeze({
    label: 'Lista "Aguardando"',
    feature: 'F36', // AA-15: o texto dos avisos muda pela tela, sem mexer no código (parametrização)
    actions: Object.freeze(['view', 'edit', 'approve']),
  }),
  // 1.1-A9: a Central provisória é a fila (D40). Revisão: exportar é ação própria (F-07), e ver exige também "Colaboradores × ver".
  'pending-items': Object.freeze({ label: 'Pendências', feature: 'F37', actions: Object.freeze(['view', 'export']) }),
  // 42 (1.1-C): gestor por centro de custo sobre a cópia dos centros de custo, usado para rotear a aprovação de gestão (A2).
  'cost-center-managers': Object.freeze({
    label: 'Gestores de centro de custo',
    feature: 'F42',
    actions: Object.freeze(['view', 'edit', 'export']), // QA da C: CSV só para quem exporta (RH e DP), como P-124/P-125
  }),
  // 1.1-C4 parte 3 (47; 6.5 PC1): procuração temporária de gestor. Criar = pedir para si (quem está no registro de gestores);
  // editar = pedir para qualquer gestor (6.5 PC1: "quando o gestor não puder, o RH atribui"); ver = ver todas. Vai à fila (P3-Q3).
  'manager-delegations': Object.freeze({
    label: 'Procurações de gestor',
    feature: 'F47',
    actions: Object.freeze(['view', 'create', 'edit', 'export']),
  }),
  // 1.1-C4 parte 4 (9.1): matriz de aprovadores — ver; editar = pedir a mudança (vai à fila; ⚠️ 3: outra pessoa do RH aprova).
  'approval-matrix': Object.freeze({
    label: 'Matriz de aprovadores',
    feature: 'F32',
    actions: Object.freeze(['view', 'edit', 'export']),
  }),
  // b7 (D56; P4): registro LGPD (base legal, retenção) e a trilha de acesso a dado restrito — parte da trilha (37).
  lgpd: Object.freeze({
    label: 'LGPD (registro e acessos a dados restritos)',
    feature: 'F37',
    actions: Object.freeze(['view', 'edit', 'approve']),
  }),
  parameters: Object.freeze({ label: 'Parametrização', feature: 'F36', actions: Object.freeze(['view', 'edit']) }),
  // Onda 2 / B2 (05; D28): importar as marcações do ponto (AFD/AEJ da Portaria 671). Criar = gerar a prévia e enviar o arquivo
  // para aprovação (etapa do DP; ON2-7). Ainda sem grupo com a permissão e sem tela: quem vê e quem importa dependem do
  // registro LGPD do ponto (P-151).
  'time-punches': Object.freeze({ label: 'Ponto (importação de marcações)', feature: 'F05', actions: Object.freeze(['create']) }),
  // Onda 2 / B5 (05): linha do tempo (marcações + ausências), faltas, atrasos e marcações ímpares, e as justificativas (criar =
  // pedir a justificativa; o DP aprova na Central, ON2-13). "Todos" para o RH/DP; "da minha equipe" para o gestor. Sementes
  // (Tadeu, 10/12): só VER — RH, DP e Gestão de pessoas (todos; Bruno, 14/12), GESTOR (a equipe). Pedir a justificativa: nenhum grupo (ON2-13).
  'time-records': Object.freeze({
    label: 'Ponto e ocorrências (todos os colaboradores)',
    feature: 'F05',
    actions: Object.freeze(['view', 'create']),
  }),
  // Ponto (Bruno, 11/12): marcar o colaborador como "Dispensado de registro de ponto" (o pedido passa pela aprovação, D10).
  'time-clock-exemption': Object.freeze({ label: 'Dispensa de registro de ponto', feature: 'F05', actions: Object.freeze(['edit']) }),
  // NSI-12 (05; D28): leitura do RHiD (Control iD) pela API — ver o registro das leituras; "Ler agora" = criar uma leitura.
  // Dado real só com o tratamento "Registro de ponto" confirmado no registro LGPD (P-151). Nenhum grupo recebe nas sementes.
  'rhid-reading': Object.freeze({ label: 'Leitura do RHiD (ponto)', feature: 'F05', actions: Object.freeze(['view', 'create']) }),
  'time-records-team': Object.freeze({
    label: 'Ponto e ocorrências da minha equipe',
    feature: 'F05',
    actions: Object.freeze(['view', 'create']),
  }),
  // Onda 2 / B7 (08, D41): relatório de VA, refeição e VT × presença (só leitura; a regra D5 é parâmetro sem valor). Nenhum
  // grupo recebe nas sementes.
  // Onda 3 / O3-1 (07): cadastro dos pontos de acesso (barreiras do P2P). Nenhum grupo recebe nas sementes.
  'access-points': Object.freeze({ label: 'Pontos de acesso', feature: 'F07', actions: Object.freeze(['view', 'edit', 'export']) }),
  // Onda 3 / O3-2 (30): painel do gestor (sempre a hierarquia de quem vê). Nenhum grupo recebe nas sementes.
  'manager-panel': Object.freeze({ label: 'Painel do gestor', feature: 'F30', actions: Object.freeze(['view']) }),
  // Onda 3 / O3-3 (06, 07; AK-4 a AK-6): leitura do P2P (ver o registro; "Ler agora" = criar uma leitura), presentes agora
  // (todos, também para emergência) e presença × ponto (CLT; todos ou a hierarquia abaixo). Sementes: só "Presentes agora" —
  // RH, DP, Gestão de pessoas e Segurança veem e exportam (Tadeu, 10/12; ON3-4). Os demais, nenhum grupo.
  'p2p-reading': Object.freeze({ label: 'Leitura do P2P', feature: 'F06', actions: Object.freeze(['view', 'create']) }),
  // Onda 3 / O3-4 (AK-5): passagens sem ligação com o cadastro; editar = pedir a ligação à mão (outra pessoa do RH aprova).
  'p2p-links': Object.freeze({ label: 'Passagens sem ligação (P2P)', feature: 'F06', actions: Object.freeze(['view', 'edit']) }),
  'presence-now': Object.freeze({ label: 'Presentes agora', feature: 'F07', actions: Object.freeze(['view', 'export']) }),
  'presence-check': Object.freeze({ label: 'Presença × ponto (todos)', feature: 'F06', actions: Object.freeze(['view', 'export']) }),
  // NSI-12 (v2.4 §9.1 [DEF]: "Gestor direto justifica → RH valida"): criar = o gestor direto justifica a diferença entre P2P e
  // ponto; vira pedido na Central com etapa do RH. Nenhum grupo recebe nas sementes (o ADMIN concede em Grupos).
  'presence-check-team': Object.freeze({
    label: 'Presença × ponto da minha equipe',
    feature: 'F06',
    actions: Object.freeze(['view', 'create', 'export']),
  }),
  'benefit-presence': Object.freeze({
    label: 'Relatório de VA, refeição e VT × presença',
    feature: 'F08',
    actions: Object.freeze(['view', 'export']),
  }),
  // Onda 2 / B3 (04; 9.1 "Gestor (folga abonada) ou RH → DP"). Quem pede por enquanto: RH (todos) e gestor (a equipe); o
  // pedido pelo próprio colaborador espera a P-158. Aprovar é na Central (approvals-hr/dp e o gestor do centro de custo).
  absences: Object.freeze({
    label: 'Férias e ausências (todos os colaboradores)',
    feature: 'F04',
    actions: Object.freeze(['view', 'create']),
  }),
  // Tadeu, 10/12 (ON2-9): o CID e o anexo do atestado (dado de saúde, LGPD art. 11) ficam numa permissão à parte, só RH e DP —
  // exceção provisória [A CONFIRMAR COM O TADEU]. Ver a ausência (tipo, período, dias) continua com "Férias e ausências".
  'absence-medical': Object.freeze({
    label: 'Ver CID e anexo do atestado',
    feature: 'F04',
    sensitive: true,
    sensitiveNote: 'Permissão sensível: dado de saúde (CID e anexo do atestado). Exceção provisória: só RH e DP, a confirmar com o Tadeu.',
    actions: Object.freeze(['view']),
  }),
  'absences-team': Object.freeze({
    label: 'Férias e ausências da minha equipe',
    feature: 'F04',
    actions: Object.freeze(['view', 'create']),
  }),
  // Onda 2 / B4 (04 [DEF]: "Saldos iniciais vêm de planilha do DP, pelo importador (40)"): ver e carregar os saldos.
  'vacation-balances': Object.freeze({ label: 'Saldos de férias', feature: 'F04', actions: Object.freeze(['view', 'create']) }),
  // 1.1-D (01; G10 [DEF] "organograma geral visível a todos; o detalhe segue o perfil"): ver a árvore. Abrir o cadastro de
  // uma caixa continua exigindo "Cadastro de colaboradores × ver" (P-129).
  'org-chart': Object.freeze({ label: 'Organograma', feature: 'F01', actions: Object.freeze(['view']) }),
  // Pedido do Tadeu (26/11): organograma provisório de áreas (dado carregado pela tela) e a troca para o automático (P-78).
  // Editar = pedir a carga ou a troca; a Diretoria aprova (etapa "board"). Ver é o mesmo do organograma.
  'org-chart-provisional': Object.freeze({ label: 'Organograma provisório', feature: 'F01', actions: Object.freeze(['edit']) }),
  // 1.1-F8 (02): cargos e salários. O salário praticado é visto só com "Salário × ver" (S1; P-122) — permissão à parte.
  'job-titles': Object.freeze({ label: 'Cargos e salários', feature: 'F02', actions: Object.freeze(['view', 'edit', 'export']) }),
  // 1.1-A (03; 7.1): cópia SOMENTE LEITURA dos centros de custo do ERP (não há criar/editar: o dono é o ERP, E2) e o registro
  // das sincronizações, com o "Sincronizar agora" (criar uma execução). Quem recebe: P-124 (assunção).
  'cost-centers': Object.freeze({ label: 'Centros de custo (cópia do ERP)', feature: 'F03', actions: Object.freeze(['view', 'export']) }),
  'cost-center-sync': Object.freeze({
    label: 'Sincronização dos centros de custo',
    feature: 'F03',
    actions: Object.freeze(['view', 'create']),
  }),
  // 1.1-B (36): cadastros do RH em lista — etiquetas de regime (46), tipos de feriado e feriados (43), tipos de efeito (44).
  // Editar = pedir a alteração (vai para a fila; outra pessoa do RH aprova). Exportar: F-07. Quem recebe: P-125 (assunção).
  'regime-tags': Object.freeze({
    label: 'Etiquetas de regime de contratação',
    feature: 'F46',
    actions: Object.freeze(['view', 'edit', 'export']),
  }),
  holidays: Object.freeze({ label: 'Feriados e tipos de feriado', feature: 'F43', actions: Object.freeze(['view', 'edit', 'export']) }),
  'effect-types': Object.freeze({ label: 'Tipos de efeito da emenda', feature: 'F44', actions: Object.freeze(['view', 'edit', 'export']) }),
  // Onda 2 / B3 (04: regras em cadastro com status ativa/inativa)
  'justification-reasons': Object.freeze({
    label: 'Motivos de justificativa do ponto',
    feature: 'F05',
    actions: Object.freeze(['view', 'edit', 'export']),
  }),
  'absence-types': Object.freeze({ label: 'Tipos de ausência', feature: 'F04', actions: Object.freeze(['view', 'edit', 'export']) }),
  imports: Object.freeze({ label: 'Importador de planilhas', feature: 'F40', actions: Object.freeze(['view', 'create', 'approve']) }),
  // b8 (D55; P-107): empresas do grupo (código × raiz do CNPJ), para ligar o XML do eSocial ao cadastro.
  companies: Object.freeze({ label: 'Empresas do grupo', feature: 'F41', actions: Object.freeze(['view', 'edit']) }),
  esocial: Object.freeze({ label: 'Checagem eSocial', feature: 'F41', actions: Object.freeze(['view', 'create']) }),
  // 1.2-esocial-custo (AA-18, Bruno 12/11): custo de pessoal pelo eSocial. Importar = criar; de/para de rubricas = editar (vai à
  // fila); "Aprovar e liberar" a competência = aprovar. Ver = a conferência (totais por empresa, sem dado individual).
  'personnel-cost': Object.freeze({
    label: 'Custo de pessoal (eSocial)',
    feature: 'AA-18',
    actions: Object.freeze(['view', 'create', 'edit', 'approve']),
  }),
  // A visão individual (nome, CPF, verbas por matrícula): "ver" (consultar a tabela) e "exportar" (.xlsx) são ações separadas.
  // AA-18 (Diretoria, 12/11/2026): ver = DP e DIRETORIA; exportar = só o DP; o ADMIN fica sem a visão individual.
  'personnel-cost-individual': Object.freeze({
    label: 'Custo de pessoal — visão individual',
    feature: 'AA-18',
    sensitive: true,
    sensitiveNote:
      'Permissão sensível: verbas e salário de cada pessoa. Quem administra grupos não a dá a um grupo do qual faz parte (Q-T4).',
    actions: Object.freeze(['view', 'export']),
    selfGrantForbidden: true,
  }),
  // "Ver salário" (v2.4 35/6.7, S1 [DEF]; D54): permissão própria, dada a grupos. T-16 (Tadeu, 19/10): dois alcances —
  // "Salário" = alcance TOTAL (RH, DP, Diretoria e Administrador, Q-T4) e "Salário da minha equipe" = alcance EQUIPE (o
  // Gestor, só os colaboradores dos centros de custo de que é gestor; não dá acesso a Cargos e salários). A segregação da
  // P-87 saiu (Q-T4): quem administra grupos não dá estas permissões a si mesmo (selfGrantForbidden).
  salary: Object.freeze({
    label: 'Salário',
    feature: 'F35',
    sensitive: true,
    sensitiveNote:
      'Permissão sensível: ver salário de todos (alcance total) e Cargos e salários. Quem administra grupos não a dá a um grupo do qual faz parte (Q-T4).',
    actions: Object.freeze(['view']),
    selfGrantForbidden: true,
  }),
  'salary-team': Object.freeze({
    label: 'Salário da minha equipe',
    feature: 'F35',
    sensitive: true,
    sensitiveNote:
      'Permissão sensível: ver o salário só dos colaboradores dos centros de custo de que a pessoa é gestora (T-16). Não dá acesso a Cargos e salários.',
    actions: Object.freeze(['view']),
    selfGrantForbidden: true,
  }),
});

/** Matriz da tela de perfis: módulo × ações usadas, na ordem do catálogo. */
export const PERMISSION_MATRIX = Object.freeze(
  Object.entries(MODULES).map(([module, entry]) =>
    Object.freeze({
      module,
      label: entry.label,
      sensitive: entry.sensitive === true,
      sensitiveNote: entry.sensitiveNote ?? null, // aviso mostrado na tela de perfis ao marcar (só texto; não cria regra)
      actions: entry.actions,
    }),
  ),
);

/**
 * Segregação de funções (P-87): permissões que não podem ficar com a mesma pessoa (nem no mesmo grupo, nem somando
 * grupos). Ex.: "Salário × ver" com "Grupos de usuários × editar". Regra do catálogo, nunca por nome de grupo.
 * @returns {{ module: string, action: string, conflict: { module: string, action: string } }[]}
 */
export const SEGREGATION_RULES = Object.freeze(
  Object.entries(MODULES).flatMap(([module, entry]) =>
    (entry.segregatedFrom ?? []).flatMap((conflict) => entry.actions.map((action) => Object.freeze({ module, action, conflict }))),
  ),
);

/** Q-T4 (substitui a P-87): permissões que quem administra grupos não dá a um grupo do qual faz parte ("módulo|ação"). */
export const SELF_GRANT_FORBIDDEN = Object.freeze(
  new Set(
    Object.entries(MODULES).flatMap(([module, entry]) =>
      entry.selfGrantForbidden ? entry.actions.map((action) => `${module}|${action}`) : [],
    ),
  ),
);

/** Segregação violada num conjunto de permissões ("módulo:ação")? Devolve a primeira regra violada ou null. */
export function segregationViolation(permissions) {
  const has = new Set(permissions);
  return (
    SEGREGATION_RULES.find(
      (rule) => has.has(`${rule.module}:${rule.action}`) && has.has(`${rule.conflict.module}:${rule.conflict.action}`),
    ) ?? null
  );
}

/** A combinação está na matriz (módulo conhecido e ação usada por ele)? */
export function isMatrixPermission(module, action) {
  return isKnownModule(module) && MODULES[module].actions.includes(action);
}

export function isKnownAction(action) {
  return typeof action === 'string' && Object.hasOwn(ACTIONS, action);
}

export function isKnownModule(module) {
  return typeof module === 'string' && Object.hasOwn(MODULES, module);
}
