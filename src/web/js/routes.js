// Tabela de rotas (sem DOM, testável no Node). O estado navegável fica na URL (lição B9 do protótipo).
// public: acessível sem login. Toda outra tela exige sessão (a proteção real dos dados é sempre no servidor).
// permission: "módulo:ação" que mostra o item de menu (F35); sem ela o item some e a API responde 403. Várias separadas
// por "|" = basta uma (ex.: o importador aparece para quem tem "ver" ou "criar").
// Rotas com parâmetro (pattern): o id vem da URL, mas quem decide o acesso é sempre o servidor; o título da aba nunca
// repete o id (lição B9).

export const APP_NAME = 'PeopleFlow';
export const LOGIN_PATH = '/login';

const ID = '([A-Za-z0-9-]{1,64})';
/** 1.1-B: os cadastros do RH em lista (o servidor confere de novo; aqui só monta a tela). */
const REGISTER =
  '(etiquetas-regime|tipos-feriado|feriados|tipos-efeito|tipos-ausencia|motivos-justificativa|pontos-acesso|de-para-centros-custo|aguardando)'; // QA da B: endereços em português

export const ROUTES = Object.freeze([
  { path: '/', title: 'Início', page: 'home' },
  { path: '/sobre', title: 'Situação do projeto', page: 'about' },
  {
    path: '/colaboradores',
    title: 'Colaboradores',
    page: 'collaborators',
    permission: 'collaborators:view|collaborators-team:view',
    awaiting: 'colaboradores', // 1.1-F1 (AA-15): avisos da lista "Aguardando"
  },
  { path: '/colaboradores/novo', title: 'Novo colaborador', page: 'collaboratorNew', section: '/colaboradores' },
  { pattern: new RegExp(`^/colaboradores/${ID}$`), title: 'Colaborador', page: 'collaboratorDetail', section: '/colaboradores' },
  {
    pattern: new RegExp(`^/colaboradores/${ID}/editar$`),
    title: 'Editar colaborador',
    page: 'collaboratorEdit',
    section: '/colaboradores',
  },
  // b1: fila de aprovação (todo usuário com sessão: cada um vê o que pode decidir e o que pediu).
  { path: '/aprovacoes', title: 'Aprovações', page: 'approvals' },
  { path: '/aprovacoes/minhas', title: 'Minhas solicitações', page: 'approvalsMine', section: '/aprovacoes' },
  // 1.1-C4.1: pedidos com pergunta para esta pessoa responder (antes do endereço do pedido)
  { path: '/aprovacoes/perguntas', title: 'Perguntas para mim', page: 'approvalsQuestions', section: '/aprovacoes' },
  // 1.1-A9: antes do endereço do pedido (/aprovacoes/<id>), que também casaria com "pendencias".
  { path: '/aprovacoes/pendencias', title: 'Pendências', page: 'approvalsPending', section: '/aprovacoes', awaiting: 'pendencias' },
  // 1.1-C4.2 (45): os formulários da emenda desta pessoa, na Central (antes do endereço do pedido)
  { path: '/aprovacoes/emenda', title: 'Formulários da emenda', page: 'approvalsBridge', section: '/aprovacoes' },
  { pattern: new RegExp(`^/aprovacoes/${ID}$`), title: 'Pedido de aprovação', page: 'approvalDetail', section: '/aprovacoes' },
  {
    path: '/gestores-centro-custo',
    awaiting: 'gestores-centro-custo',
    title: 'Gestores de centro de custo',
    page: 'costCenterManagers',
    permission: 'cost-center-managers:view',
  },
  // 1.1-C: um centro de custo (o código da cópia, que tem pontos; registro antigo do b1 pode ter outros caracteres).
  {
    pattern: /^\/gestores-centro-custo\/([^/]{1,600})$/,
    paramNames: ['key'],
    title: 'Gestor do centro de custo',
    page: 'costCenterManagerDetail',
    section: '/gestores-centro-custo',
  },
  { path: '/grupos', title: 'Grupos de usuários', page: 'profiles', permission: 'access-profiles:view' },
  { path: '/grupos/novo', title: 'Novo grupo', page: 'profileNew', section: '/grupos' },
  { pattern: new RegExp(`^/grupos/${ID}$`), title: 'Grupo de usuários', page: 'profileDetail', section: '/grupos' },
  {
    path: '/importacoes/colaboradores',
    awaiting: 'importacao',
    title: 'Importar colaboradores',
    page: 'importUpload',
    permission: 'imports:view|imports:create',
  },
  {
    pattern: new RegExp(`^/importacoes/${ID}$`),
    title: 'Prévia da importação',
    page: 'importPreview',
    section: '/importacoes/colaboradores',
  },
  // b4: conferência da carga (quem gerou acompanha; quem tem "Importador × aprovar" confere). O servidor decide (404).
  {
    pattern: new RegExp(`^/importacoes/${ID}/conferencia$`),
    title: 'Conferência da carga',
    page: 'importReview',
    section: '/importacoes/colaboradores',
  },
  { path: '/esocial', title: 'Checagem eSocial', page: 'esocialUpload', permission: 'esocial:view|esocial:create' },
  // 1.2-esocial-custo (AA-18): custo de pessoal pelo eSocial
  { path: '/custo-pessoal', title: 'Custo de pessoal · eSocial', page: 'cost', permission: 'personnel-cost:view' },
  // Onda 2 / B7 (08, D41): VA, refeição e VT × presença (regra D5 como parâmetro sem valor)
  { path: '/beneficios/presenca', title: 'VA, refeição e VT × presença', page: 'benefitPresence', permission: 'benefit-presence:view' },
  // Onda 3 / O3-2 (30): painel do gestor (a hierarquia de quem está logado)
  { path: '/painel-gestor', title: 'Painel do gestor', page: 'managerPanel', permission: 'manager-panel:view' },
  // Onda 3 / O3-3 (06, 07): presença pelo P2P
  { path: '/presenca/agora', title: 'Presentes agora', page: 'presenceNow', permission: 'presence-now:view' },
  { path: '/presenca/ponto', title: 'Presença × ponto', page: 'presenceCheck', permission: 'presence-check:view|presence-check-team:view' },
  { path: '/presenca/leitura', title: 'Leitura do P2P', page: 'presenceReading', permission: 'p2p-reading:view' },
  { path: '/presenca/pendencias', title: 'Passagens sem ligação', page: 'presencePending', permission: 'p2p-links:view' }, // O3-4
  // NSI-12: o gestor direto justifica a diferença do dia (Central, etapa do RH)
  {
    path: '/presenca/ponto/justificar',
    title: 'Justificar presença × ponto',
    page: 'presenceJustify',
    permission: 'presence-check-team:create',
    section: '/presenca/ponto',
  },
  {
    path: '/presenca/pendencias/ligar',
    title: 'Ligar passagens à mão',
    page: 'presenceLink',
    permission: 'p2p-links:edit',
    section: '/presenca/pendencias',
  },
  {
    path: '/custo-pessoal/tabela',
    title: 'Custo de pessoal · tabela',
    page: 'costTable',
    permission: 'personnel-cost:view',
    section: '/custo-pessoal',
  },
  // b8: empresas do grupo (código × raiz do CNPJ) para a chave do eSocial.
  { path: '/empresas', title: 'Empresas do grupo', page: 'companies', permission: 'companies:view', awaiting: 'empresas' },
  // 1.1-C4.2 (45): emenda de feriados — campanhas (RH, Diretoria, ADMIN) e o formulário do gestor ("nova" antes do id)
  { path: '/emenda', title: 'Emenda de feriados', page: 'holidayBridge', permission: 'holiday-bridge:view' },
  // Onda 2 / B3-B4 (04): férias e ausências (pedido, lista e saldos); a aprovação é na Central
  {
    path: '/ferias-ausencias',
    title: 'Férias e ausências',
    page: 'absences',
    permission: 'absences:view|absences-team:view|vacation-balances:view',
  },
  {
    path: '/ferias-ausencias/calendario',
    title: 'Calendário de ausências',
    page: 'absenceCalendar',
    section: '/ferias-ausencias',
    permission: 'absences:view|absences-team:view',
  },
  {
    path: '/ferias-ausencias/saldos',
    title: 'Saldos de férias',
    page: 'absenceBalances',
    section: '/ferias-ausencias',
    permission: 'vacation-balances:view|absences-team:view',
  },
  {
    path: '/ferias-ausencias/novo',
    title: 'Novo pedido de ausência',
    page: 'absenceNew',
    section: '/ferias-ausencias',
    permission: 'absences:create|absences-team:create',
  },
  // Onda 2 / B5 (05): ponto — ocorrências, linha do tempo e importação do arquivo (só fictício até a P-151)
  {
    path: '/ponto',
    title: 'Ponto e ocorrências',
    page: 'timeRecords',
    permission: 'time-records:view|time-records-team:view|time-punches:create',
  },
  {
    path: '/ponto/linha-do-tempo',
    title: 'Linha do tempo do ponto',
    page: 'timeRecordTimeline',
    section: '/ponto',
    permission: 'time-records:view|time-records-team:view',
  },
  {
    path: '/ponto/importar',
    title: 'Importar arquivo de ponto',
    page: 'timeRecordImport',
    section: '/ponto',
    permission: 'time-punches:create',
  },
  // NSI-12: leitura do RHiD (Control iD)
  {
    path: '/ponto/leitura-rhid',
    title: 'Leitura do RHiD',
    page: 'timeRecordRhid',
    section: '/ponto',
    permission: 'rhid-reading:view',
  },
  { path: '/emenda/nova', title: 'Nova campanha da emenda', page: 'holidayBridgeNew', section: '/emenda' },
  { pattern: new RegExp(`^/emenda/formularios/${ID}$`), title: 'Formulário da emenda', page: 'holidayBridgeForm', section: '/aprovacoes' },
  { pattern: new RegExp(`^/emenda/${ID}$`), title: 'Campanha da emenda', page: 'holidayBridgeDetail', section: '/emenda' },
  // 1.1-C4 parte 3 (47): procurações de gestor ("nova" antes do id). O procurador sem permissão chega pela Central.
  {
    path: '/procuracoes',
    title: 'Procurações',
    page: 'delegations',
    permission: 'manager-delegations:view|manager-delegations:create|manager-delegations:edit',
  },
  { path: '/procuracoes/nova', title: 'Nova procuração', page: 'delegationNew', section: '/procuracoes' },
  // 1.1-C4 parte 4 (9.1): matriz de aprovadores ("nova" antes do id; o id do padrão do sistema é "padrao-<processo>")
  { path: '/matriz-aprovadores', title: 'Matriz de aprovadores', page: 'approvalMatrix', permission: 'approval-matrix:view' },
  { path: '/matriz-aprovadores/nova', title: 'Nova linha da matriz', page: 'approvalMatrixNew', section: '/matriz-aprovadores' },
  {
    pattern: /^\/matriz-aprovadores\/([A-Za-z0-9-]{1,80})$/,
    title: 'Linha da matriz',
    page: 'approvalMatrixDetail',
    section: '/matriz-aprovadores',
  },
  { pattern: new RegExp(`^/procuracoes/${ID}$`), title: 'Procuração', page: 'delegationDetail', section: '/procuracoes' },
  // 1.1-C4.1 (F36): parametrização (o prazo da Central e o corte do organograma), pela fila.
  { path: '/parametros', title: 'Parâmetros', page: 'parameters', permission: 'parameters:view' },
  // 1.1-B (36): cadastros do RH em lista. O servidor decide quem vê e quem pede alteração (P-125). "novo" vem antes do id.
  {
    path: '/cadastros-rh',
    title: 'Cadastros do RH',
    page: 'hrRegisters',
    permission:
      'regime-tags:view|holidays:view|effect-types:view|absence-types:view|justification-reasons:view|access-points:view|cost-center-mapping:view|awaiting-items:view',
  },
  {
    pattern: new RegExp(`^/cadastros-rh/${REGISTER}$`),
    paramNames: ['register'],
    title: 'Cadastro do RH',
    page: 'hrRegisterList',
    section: '/cadastros-rh',
  },
  // 1.1-A10 (DP-3): planilha do DE → PARA ("planilha" antes do id)
  {
    path: '/cadastros-rh/de-para-centros-custo/planilha',
    title: 'Carregar planilha do DE → PARA',
    page: 'hrMappingSpreadsheet',
    section: '/cadastros-rh',
  },
  {
    pattern: new RegExp(`^/cadastros-rh/${REGISTER}/novo$`),
    paramNames: ['register'],
    title: 'Novo item',
    page: 'hrRecordNew',
    section: '/cadastros-rh',
  },
  {
    pattern: new RegExp(`^/cadastros-rh/${REGISTER}/${ID}/editar$`),
    paramNames: ['register', 'id'],
    title: 'Alterar item',
    page: 'hrRecordEdit',
    section: '/cadastros-rh',
  },
  {
    pattern: new RegExp(`^/cadastros-rh/${REGISTER}/${ID}$`),
    paramNames: ['register', 'id'],
    title: 'Item do cadastro',
    page: 'hrRecordDetail',
    section: '/cadastros-rh',
  },
  // 1.1-F8 (02): cargos e salários. "novo" vem antes do id.
  { path: '/cargos', title: 'Cargos e salários', page: 'jobTitles', permission: 'job-titles:view', awaiting: 'cargos' },
  { path: '/cargos/novo', title: 'Novo cargo', page: 'jobTitleNew', section: '/cargos' },
  // 1.1-A13: tabela de funções do Alterdata (antes do id)
  { path: '/cargos/funcoes-alterdata', title: 'Carregar funções do Alterdata', page: 'jobTitleLoad', section: '/cargos' },
  { pattern: new RegExp(`^/cargos/${ID}/editar$`), title: 'Alterar cargo', page: 'jobTitleEdit', section: '/cargos' },
  { pattern: new RegExp(`^/cargos/${ID}$`), title: 'Cargo', page: 'jobTitleDetail', section: '/cargos' },
  // 1.1-D (01; G10): organograma, visível a todos os grupos (o detalhe segue a permissão, no servidor).
  { path: '/organograma', title: 'Organograma', page: 'orgChart', permission: 'org-chart:view', awaiting: 'organograma' },
  // 1.1-A: cópia somente leitura dos centros de custo do ERP e o registro das sincronizações (ADMIN, 7.1).
  {
    path: '/centros-de-custo',
    title: 'Centros de custo',
    page: 'costCenters',
    permission: 'cost-centers:view',
    awaiting: 'centros-custo',
  },
  {
    path: '/centros-de-custo/sincronizacoes',
    title: 'Sincronizações dos centros de custo',
    page: 'costCenterSync',
    section: '/centros-de-custo',
  },
  { pattern: new RegExp(`^/esocial/${ID}$`), title: 'Resultado da checagem eSocial', page: 'esocialResult', section: '/esocial' },
  {
    pattern: new RegExp(`^/custo-pessoal/importacoes/${ID}$`),
    title: 'Conferência do custo de pessoal',
    page: 'costConference',
    permission: 'personnel-cost:view',
    section: '/custo-pessoal',
  },
  // b5: usuários (TI/ADMIN), senha da própria pessoa e ferramentas de teste (só dev/teste; a API não existe fora deles).
  { path: '/usuarios', title: 'Usuários', page: 'users', permission: 'users:view' },
  { path: '/emails', title: 'E-mails enviados', page: 'emailStatus', permission: 'email-status:view' }, // NSI-364
  { path: '/usuarios/novo', title: 'Novo usuário', page: 'userNew', section: '/usuarios' },
  { pattern: new RegExp(`^/usuarios/${ID}$`), title: 'Usuário', page: 'userDetail', section: '/usuarios' },
  { path: '/trocar-senha', title: 'Trocar a senha', page: 'changePassword' },
  // b7: registro LGPD e trilha de acesso a dado restrito (ADMIN e DIRETORIA).
  { path: '/lgpd', title: 'LGPD', page: 'lgpd', permission: 'lgpd:view' },
  { path: '/ferramentas-de-teste', title: 'Ferramentas de teste', page: 'devTools', permission: 'dev-tools:view' },
  { path: LOGIN_PATH, title: 'Entrar', page: 'login', public: true },
  // public + publicOnly: telas da porta de entrada; com sessão, levam ao início.
  { path: '/esqueci-senha', title: 'Esqueci a senha', page: 'forgotPassword', public: true },
  { path: '/redefinir-senha', title: 'Criar uma nova senha', page: 'resetPassword', public: true },
]);

/** Endereços antigos que levam ao novo (b6: "perfis de acesso" viraram "grupos de usuários"). Só o começo muda. */
const LEGACY_PREFIXES = Object.freeze([
  ['/perfis', '/grupos'],
  // 1.1-B (QA): os cadastros do RH tinham o nome interno em inglês no endereço.
  ['/cadastros-rh/regime-tags', '/cadastros-rh/etiquetas-regime'],
  ['/cadastros-rh/holiday-types', '/cadastros-rh/tipos-feriado'],
  ['/cadastros-rh/holidays', '/cadastros-rh/feriados'],
  ['/cadastros-rh/effect-types', '/cadastros-rh/tipos-efeito'],
]);

/** Caminho novo de um endereço antigo, ou null. Sempre interno (o prefixo novo é fixo). */
export function legacyRedirect(pathname) {
  for (const [from, to] of LEGACY_PREFIXES) {
    if (pathname === from || pathname.startsWith(`${from}/`)) return to + pathname.slice(from.length);
  }

  return null;
}

/** Resolve o caminho; rota desconhecida vira "não encontrado" (sem repetir o caminho no título). */
export function resolveRoute(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const exact = ROUTES.find((route) => route.path === normalized);
  if (exact) {
    return exact;
  }

  for (const route of ROUTES) {
    const match = route.pattern?.exec(normalized);
    if (match) {
      // paramNames: nomes dos grupos do padrão, na ordem (padrão: um só, "id").
      const names = route.paramNames ?? ['id'];
      return { ...route, path: normalized, params: Object.fromEntries(names.map((name, index) => [name, match[index + 1]])) };
    }
  }

  return { path: normalized, title: 'Página não encontrada', page: 'notFound' };
}

/** Título da aba: "Tela · PeopleFlow", sem dado sensível. */
export function documentTitle(route) {
  return `${route.title} · ${APP_NAME}`;
}
