// Casca da aplicação (JavaScript puro, sem framework). Navegação por URL com History API:
// links reais (copiáveis, abrem em nova aba), voltar/avançar e refresh mantêm a tela (lições B9–B11 do protótipo).
// Sessão: login próprio (F-01). Sem sessão, telas protegidas levam ao login; a proteção real dos dados é no servidor.
import { el } from './dom.js';
import { stateView } from './components/state.js';
import { createStatusRegion } from './components/form-status.js';
import { documentTitle, legacyRedirect, LOGIN_PATH, resolveRoute } from './routes.js';
import { fetchCurrentUser, logout } from './api.js';
import { loginPage } from './pages/login.js';
import { collaboratorsPage } from './pages/collaborators.js';
import { collaboratorDetailPage, collaboratorFormPage } from './pages/collaborator.js';
import { profilesPage, profileDetailPage, profileFormPage } from './pages/profiles.js';
import { importPreviewPage, importReviewPage, importUploadPage } from './pages/imports.js';
import { esocialResultPage, esocialUploadPage } from './pages/esocial.js';
import { costWorkspace } from './pages/personnel-cost.js';
import { approvalDetailPage, approvalsPage, bridgeFormsPage, pendingItemsPage } from './pages/approvals.js';
import { costCenterManagerDetailPage, costCenterManagersPage } from './pages/cost-center-managers.js';
import { orgChartPage } from './pages/org-chart.js';
import { jobTitleDetailPage, jobTitleFormPage, jobTitleLoadPage, jobTitlesPage } from './pages/job-titles.js';
import { changePasswordPage, forgotPasswordPage, resetPasswordPage } from './pages/account.js';
import { userDetailPage, userNewPage, usersPage } from './pages/users.js';
import { emailStatusPage } from './pages/email-status.js';
import { devToolsPage } from './pages/dev-tools.js';
import { lgpdPage } from './pages/lgpd.js';
import { companiesPage } from './pages/companies.js';
import { parametersPage } from './pages/parameters.js';
import { holidayBridgeDetailPage, holidayBridgeFormPage, holidayBridgeNewPage, holidayBridgePage } from './pages/holiday-bridge.js';
import { absenceNewPage, absencesPage } from './pages/absences.js';
import { benefitPresencePage } from './pages/benefit-presence.js';
import { managerPanelPage } from './pages/manager-panel.js';
import {
  presenceCheckPage,
  presenceJustifyPage,
  presenceLinkPage,
  presenceNowPage,
  presencePendingPage,
  presenceReadingPage,
} from './pages/presence.js';
import { timeRecordsPage } from './pages/time-records.js';
import { costCenterSyncPage, costCentersPage } from './pages/cost-centers.js';
import { delegationDetailPage, delegationNewPage, delegationsPage } from './pages/delegations.js';
import { awaitingNotice, awaitingTable } from './components/awaiting-notice.js';
import { themeToggle } from './components/theme-toggle.js';
import { createSideMenu } from './components/side-menu.js';
import { approvalMatrixDetailPage, approvalMatrixNewPage, approvalMatrixPage } from './pages/approval-matrix.js';
import {
  hrMappingSpreadsheetPage,
  hrRecordDetailPage,
  hrRecordFormPage,
  hrRegisterListPage,
  hrRegistersPage,
} from './pages/hr-registers.js';

let currentUser = null;
let returnTo = '/';
// Enquanto a sessão não foi verificada no servidor, a navegação só atualiza o endereço: a primeira tela é desenhada
// quando a verificação termina, com o endereço ATUAL (um clique feito nesse intervalo não é desfeito — lição B10).
let sessionChecked = false;
let flash = null; // aviso de uma tela para a próxima (ex.: "alteração gravada"), consumido uma vez

const pages = {
  home: (_route, context) => [
    el('h1', {}, ['PeopleFlow']),
    createStatusRegion({ notice: context.takeFlash() }).node,
    el('p', {}, ['Sistema de Gestão de Pessoas do Grupo Serbom.']),
    el('p', { class: 'pf-muted' }, [
      // 1.1-ajustes-visualizacao (teste de 11/11): o que a fundação 1.1 já oferece; o menu mostra o que o perfil permite.
      'Fundação 1.1 disponível: cadastro de colaboradores, estrutura organizacional, aprovações e cadastros do RH. Use o menu para abrir o que o seu perfil permite.',
    ]),
  ],
  about: () => [
    el('h1', {}, ['Situação do projeto']),
    el('p', {}, ['Baseline vigente: Especificação Funcional v2.4. Planejamento: Backlog da Fase 1 v0.4 (documento derivado).']),
    el('p', {}, ['Padrão técnico da casa: em adoção (aparência e base técnica).']),
    awaitingTable(), // 1.1-F1 (AA-15): o que falta no sistema, de quem e de onde
  ],
  collaborators: (_route, context) => collaboratorsPage(context),
  collaboratorNew: (_route, context) => collaboratorFormPage(null, context),
  collaboratorDetail: (route, context) => collaboratorDetailPage(route.params.id, context),
  collaboratorEdit: (route, context) => collaboratorFormPage(route.params.id, context),
  profiles: (_route, context) => profilesPage(context),
  profileNew: (_route, context) => profileFormPage(context),
  profileDetail: (route, context) => profileDetailPage(route.params.id, context),
  importUpload: (_route, context) => importUploadPage(context),
  importPreview: (route, context) => importPreviewPage(route.params.id, context),
  importReview: (route, context) => importReviewPage(route.params.id, context),
  approvals: (_route, context) => approvalsPage('decidir', context),
  approvalsMine: (_route, context) => approvalsPage('minhas', context),
  approvalsQuestions: (_route, context) => approvalsPage('perguntas', context), // 1.1-C4.1
  approvalsPending: (_route, context) => pendingItemsPage(context), // 1.1-A9
  approvalDetail: (route, context) => approvalDetailPage(route.params.id, context),
  costCenterManagers: (_route, context) => costCenterManagersPage(context),
  orgChart: (_route, context) => orgChartPage(context),
  jobTitles: (_route, context) => jobTitlesPage(context),
  jobTitleNew: (_route, context) => jobTitleFormPage(null, context),
  jobTitleLoad: (_route, context) => jobTitleLoadPage(context), // 1.1-A13
  jobTitleEdit: (route, context) => jobTitleFormPage(route.params.id, context),
  jobTitleDetail: (route, context) => jobTitleDetailPage(route.params.id, context),
  costCenterManagerDetail: (route, context) => costCenterManagerDetailPage(route.params.key, context),
  esocialUpload: (_route, context) => esocialUploadPage(context),
  esocialResult: (route, context) => esocialResultPage(route.params.id, context),
  // 1.2.1-tela-custo: uma área de trabalho em abas (protótipo aprovado); as rotas antigas abrem a aba correspondente
  cost: (_route, context) => costWorkspace(context),
  costTable: (_route, context) => costWorkspace(context, { tab: 'tabela' }),
  costConference: (route, context) => costWorkspace(context, { tab: 'conferencia', importId: route.params.id }),
  users: (_route, context) => usersPage(context),
  emailStatus: () => emailStatusPage(), // NSI-364
  userNew: (_route, context) => userNewPage(context),
  userDetail: (route, context) => userDetailPage(route.params.id, context),
  changePassword: (_route, context) => changePasswordPage(context),
  devTools: (_route, context) => devToolsPage(context),
  lgpd: (_route, context) => lgpdPage(context),
  companies: (_route, context) => companiesPage(context),
  parameters: (_route, context) => parametersPage(context), // 1.1-C4.1
  // 1.1-C4.2 (45): emenda de feriados
  holidayBridge: (_route, context) => holidayBridgePage(context),
  absences: (_route, context) => absencesPage('pedidos', context), // Onda 2 / B3-B4
  absenceBalances: (_route, context) => absencesPage('saldos', context),
  absenceCalendar: (_route, context) => absencesPage('calendario', context), // calendário de ausências (C3)
  absenceNew: (_route, context) => absenceNewPage(context),
  timeRecords: (_route, context) => timeRecordsPage('ocorrencias', context), // Onda 2 / B5
  timeRecordTimeline: (_route, context) => timeRecordsPage('linha', context),
  timeRecordImport: (_route, context) => timeRecordsPage('importar', context),
  timeRecordRhid: (_route, context) => timeRecordsPage('leitura', context), // NSI-12
  benefitPresence: (_route, context) => benefitPresencePage(context), // Onda 2 / B7
  managerPanel: () => managerPanelPage(), // Onda 3 / O3-2
  presenceNow: (_route, context) => presenceNowPage(context), // Onda 3 / O3-3
  presenceCheck: (_route, context) => presenceCheckPage(context),
  presenceReading: (_route, context) => presenceReadingPage(context),
  presencePending: (_route, context) => presencePendingPage(context), // O3-4
  presenceLink: (_route, context) => presenceLinkPage(context),
  presenceJustify: (_route, context) => presenceJustifyPage(context), // NSI-12
  holidayBridgeNew: (_route, context) => holidayBridgeNewPage(context),
  holidayBridgeDetail: (route) => holidayBridgeDetailPage(route.params.id),
  holidayBridgeForm: (route, context) => holidayBridgeFormPage(route.params.id, context),
  approvalsBridge: (_route, context) => bridgeFormsPage(context),
  // 1.1-C4 parte 3 (47): procurações de gestor
  delegations: (_route, context) => delegationsPage(context),
  delegationNew: (_route, context) => delegationNewPage(context),
  delegationDetail: (route, context) => delegationDetailPage(route.params.id, context),
  // 1.1-C4 parte 4 (9.1): matriz de aprovadores
  approvalMatrix: (_route, context) => approvalMatrixPage(context),
  approvalMatrixNew: (_route, context) => approvalMatrixNewPage(context),
  approvalMatrixDetail: (route, context) => approvalMatrixDetailPage(route.params.id, context),
  costCenters: (_route, context) => costCentersPage(context),
  costCenterSync: (_route, context) => costCenterSyncPage(context),
  hrRegisters: (_route, context) => hrRegistersPage(context),
  hrRegisterList: (route, context) => hrRegisterListPage(route.params.register, context),
  hrRecordNew: (route, context) => hrRecordFormPage(route.params.register, null, context),
  hrMappingSpreadsheet: (_route, context) => hrMappingSpreadsheetPage(context), // 1.1-A10 (DP-3)
  hrRecordEdit: (route, context) => hrRecordFormPage(route.params.register, route.params.id, context),
  hrRecordDetail: (route, context) => hrRecordDetailPage(route.params.register, route.params.id, context),
  forgotPassword: () => forgotPasswordPage(),
  resetPassword: (_route, context) => resetPasswordPage(context),
  login: (_route, context) => loginPage({ onSuccess: () => start(returnTo, { focus: true }), notice: context.takeFlash() }),
  notFound: () => [
    el('h1', {}, ['Página não encontrada']),
    stateView('notFound', 'O endereço acessado não existe.', [el('a', { href: '/', 'data-link': '' }, ['Voltar ao início'])]),
  ],
};

const main = document.getElementById('conteudo');
const userArea = document.querySelector('.pf-user');
const sidebarUser = document.querySelector('.pf-sidebar-user'); // nome completo no topo do menu do celular
// 1.1-T: no celular o botão de tema fica no topo do menu (no cabeçalho de 360 px não cabe sem cortar o nome e o "Sair")
document
  .querySelector('.pf-sidebar-theme')
  .append(el('span', { class: 'pf-muted', 'aria-hidden': 'true' }, ['Tema']), themeToggle('pf-theme-toggle--menu'));

// Menu agrupado (pedido do Tadeu, 04/11): pesquisa, grupos e telas conforme as permissões.
const sideMenu = createSideMenu(document.querySelector('.pf-menu-area'));
// Antes da sessão ser verificada, o menu já mostra as telas sem permissão (como o HTML fixo de antes): um clique feito
// nesse intervalo vale (lição B10).
sideMenu.update({ permissions: new Set(), locked: false, route: resolveRoute(window.location.pathname) });

/** Contador de "Aprovações" = total de "Para eu decidir" (a API conta só o que esta pessoa decide). Erro: sem número. */
let badgeRequest = 0;
async function refreshApprovalsBadge() {
  const ticket = ++badgeRequest;
  if (!currentUser || currentUser.trocaDeSenha) {
    sideMenu.setBadge('aprovacoes', 0);
    return;
  }

  try {
    const response = await fetch('/api/aprovacoes/decidir?tamanho=5', {
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    });
    const body = response.ok ? await response.json() : null;
    if (ticket === badgeRequest) sideMenu.setBadge('aprovacoes', Number.isInteger(body?.total) ? body.total : 0);
  } catch {
    // Sem resposta: o menu fica como está; a tela de Aprovações mostra a lista de verdade.
  }
}

function renderUser(route) {
  sidebarUser.textContent = currentUser ? currentUser.login : '';
  // Itens de menu por permissão (F35, P-51): só para a interface; a API protege de verdade (403).
  // b5: troca de senha obrigatória (provisória ou 90 dias): o servidor recusa o resto (403); o menu some.
  sideMenu.update({
    permissions: new Set(currentUser?.permissions ?? []),
    locked: Boolean(currentUser?.trocaDeSenha),
    route,
  });

  if (!currentUser) {
    userArea.replaceChildren();
    return;
  }

  const logoutButton = el('button', { type: 'button', class: 'pf-header-action' }, ['Sair']);
  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;
    if (!(await logout())) {
      // Sem confirmação do servidor a sessão pode continuar ativa: não finge que saiu.
      logoutButton.disabled = false;
      main.querySelector('.pf-logout-error')?.remove();
      const notice = stateView('error', 'Não foi possível sair agora. Tente novamente.');
      notice.classList.add('pf-logout-error');
      main.prepend(notice);
      return;
    }

    currentUser = null;
    returnTo = '/';
    navigate(LOGIN_PATH, { replace: true });
  });
  userArea.replaceChildren(el('span', { class: 'pf-user-name' }, [currentUser.login]), themeToggle(), logoutButton); // 1.1-T
}

function render() {
  // Endereço antigo (ex.: /perfis, b6): troca pelo novo sem criar item no histórico do navegador.
  const moved = legacyRedirect(window.location.pathname);
  if (moved) window.history.replaceState(null, '', moved + window.location.search);
  const route = resolveRoute(window.location.pathname);

  // Sem sessão, só telas públicas; com sessão, a tela de login leva ao início.
  if (!currentUser && !route.public) {
    // Só caminho interno ("/x", nunca "//outro-site"): o retorno após o login não sai do PeopleFlow.
    // A query string vai junto (ex.: filtros de uma lista copiada como link — F38).
    returnTo = /^\/(?!\/)/.test(window.location.pathname) ? window.location.pathname + window.location.search : '/';
    window.history.replaceState({}, '', LOGIN_PATH);
    return render();
  }

  if (currentUser && route.public) {
    window.history.replaceState({}, '', '/');
    return render();
  }

  // b5: com troca de senha obrigatória, toda tela leva à troca (o servidor já recusa as outras chamadas).
  if (currentUser?.trocaDeSenha && route.page !== 'changePassword') {
    window.history.replaceState({}, '', '/trocar-senha');
    return render();
  }

  document.body.dataset.layout = route.public ? 'login' : 'app';
  document.body.dataset.page = route.page; // ui-login-v2: a tela de login tem visual próprio (CSS por body[data-page='login'])
  const context = {
    user: currentUser,
    // refreshUser: depois de gravar algo que pode mudar as permissões do próprio usuário (ex.: a matriz de um perfil que
    // ele tem), relê /api/usuarios/me antes de desenhar a próxima tela: o menu acompanha o que o servidor já aplica.
    navigate: async (href, { notice, refreshUser = false } = {}) => {
      if (refreshUser) {
        try {
          currentUser = await fetchCurrentUser();
        } catch {
          // Sem resposta do servidor: mantém o menu atual; a API continua decidindo (403) a cada ação.
        }
      }

      flash = notice ?? null;
      navigate(href);
    },
    takeFlash: () => {
      const message = flash;
      flash = null;
      return message;
    },
  };
  main.replaceChildren(...pages[route.page](route, context));
  // 1.1-F1 (AA-15): telas do catálogo mostram, abaixo do título, o que falta (lista "Aguardando"). O DE → PARA é a lista do
  // cadastro "de-para-centros-custo".
  const awaitingScreen =
    route.awaiting ?? (route.page === 'hrRegisterList' && route.params?.register === 'de-para-centros-custo' ? 'de-para' : null);
  if (awaitingScreen) {
    const heading = main.querySelector('h1');
    const notice = awaitingNotice(awaitingScreen);
    if (heading) heading.after(notice);
    else main.prepend(notice);
  }
  document.title = documentTitle(route);
  // Telas internas de uma seção (ex.: detalhe do colaborador) marcam o item da seção (menu.js).
  renderUser(route);
  void refreshApprovalsBadge(); // a cada tela: um pedido decidido some do número; sem sessão, zera (quem sai não deixa o seu)

  if (route.page === 'login') {
    document.getElementById('pf-login')?.focus();
  }
}

// Menu lateral, botão ☰ do Header (pedido do Tadeu, 04/11):
// - tela larga (≥ 1024 px): recolhe e mostra o menu; recolhido, a tela ocupa a largura toda. A escolha fica no navegador
//   (localStorage "pf-menu"; aplicada antes da pintura por /js/tema.js). Sem armazenamento, o menu começa aberto;
// - tela estreita (< 1024 px): começa fechado e abre por cima da tela (fundo escurecido); fecha ao escolher um item, com
//   Esc ou tocando no fundo — o comportamento do celular, agora até 1024 px.
const menuButton = document.querySelector('.pf-menu-button');
const sidebar = document.getElementById('pf-sidebar');
const backdrop = document.querySelector('.pf-backdrop'); // só no menu por cima (tela estreita)
const narrow = window.matchMedia('(max-width: 63.9375rem)');
const MENU_KEY = 'pf-menu';

function storedCollapsed() {
  try {
    return window.localStorage.getItem(MENU_KEY) === 'recolhido';
  } catch {
    return false;
  }
}

function rememberCollapsed(collapsed) {
  try {
    window.localStorage.setItem(MENU_KEY, collapsed ? 'recolhido' : 'aberto');
  } catch {
    // armazenamento bloqueado: a escolha vale só nesta página
  }
}

const menuOpen = () => sidebar.dataset.open === 'true';

function setMenuOpen(open) {
  sidebar.dataset.open = String(open);
  backdrop.hidden = !(open && narrow.matches);
  if (!narrow.matches) {
    if (open) delete document.documentElement.dataset.menu;
    else document.documentElement.dataset.menu = 'recolhido';
  }

  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
}

/** Estado inicial de cada largura: estreita começa fechado; larga, como a pessoa deixou. */
const applyMenuLayout = () => setMenuOpen(narrow.matches ? false : !storedCollapsed());
applyMenuLayout();
narrow.addEventListener('change', applyMenuLayout);

menuButton.addEventListener('click', () => {
  const open = !menuOpen();
  setMenuOpen(open);
  if (!narrow.matches) rememberCollapsed(!open);
});

// Tocar no fundo escurecido fecha o menu e devolve o foco ao botão (como o Esc). O pointerdown/mousedown no fundo não
// pode levar o foco para o body (ação padrão do navegador), seja qual for a ordem dos eventos de toque do aparelho.
// Após toque ou clique o navegador não desenha o anel de foco (:focus-visible), mas o foco está no botão.
for (const type of ['pointerdown', 'mousedown']) {
  backdrop.addEventListener(type, (event) => event.preventDefault());
}

backdrop.addEventListener('click', () => {
  setMenuOpen(false);
  menuButton.focus();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && narrow.matches && menuOpen()) {
    setMenuOpen(false);
    menuButton.focus();
  }
});

/**
 * focus: move o foco para o conteúdo (navegação dentro do app); na abertura da página o foco fica no início do documento.
 * closeMenu: navegar fecha o menu por cima (tela estreita); a primeira tela (start) não fecha — quem tocou em "Abrir menu"
 * enquanto a sessão era verificada não vê o menu fechar sozinho. Na tela larga, navegar não mexe no menu.
 */
function navigate(href, { replace = false, focus = true, closeMenu = true } = {}) {
  if (href !== window.location.pathname + window.location.search) {
    window.history[replace ? 'replaceState' : 'pushState']({}, '', href);
  }

  if (!sessionChecked) {
    return; // start() desenha a tela do endereço atual quando a sessão for conhecida
  }

  if (closeMenu && narrow.matches) setMenuOpen(false);
  render();
  if (focus && document.body.dataset.layout === 'app') {
    main.focus();
  }
}

// Intercepta só links internos marcados; o resto segue o comportamento normal do navegador.
document.addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a[data-link]') : null;
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }

  event.preventDefault();
  navigate(link.getAttribute('href'));
});

window.addEventListener('popstate', () => sessionChecked && render());

/**
 * Verifica a sessão no servidor e mostra a tela pedida (ou o login).
 * @param {string} [path] destino explícito (ex.: volta após o login); sem ele, o endereço ATUAL depois da verificação.
 */
/** b10: faixa da homologação (fixa, com a versão), mostrada uma vez, antes do login. Sem resposta, nada muda. */
let environmentShown = false;
let environmentAnswer = null; // 1.2.2 (item 2.7): a resposta de /api/ambiente, para a faixa do certificado
async function showEnvironment() {
  if (environmentShown) return;
  environmentShown = true;
  try {
    const response = await fetch('/api/ambiente', { credentials: 'same-origin', headers: { accept: 'application/json' } });
    const info = response.ok ? await response.json() : null;
    environmentAnswer = info;
    if (!info?.faixa) return;
    // ui-login-ajustes: o texto vai em partes para caber no celular (a parte "— ambiente de teste" some em telas estreitas e
    // a versão termina em "…" se faltar espaço); o texto inteiro continua no DOM e no title.
    const fullText = `${info.faixa} — ambiente de teste${info.versao ? ` · versão ${info.versao}` : ''}`;
    const banner = el('div', { class: 'pf-env-banner', role: 'note', title: fullText }, [
      el('span', { class: 'pf-env-banner-texto' }, [
        info.faixa,
        el('span', { class: 'pf-env-banner-detalhe' }, [' — ambiente de teste']),
        info.versao ? ` · versão ${info.versao}` : '',
      ]),
    ]);
    document.body.prepend(banner);
    document.documentElement.style.setProperty('--pf-env-banner', '32px');
  } catch {
    // Sem conexão: a tela de erro de conexão já aparece no start().
  }
}

/**
 * 1.2.2 (item 2.7): na homologação com certificado autoassinado, uma segunda faixa fixa, logo abaixo da da homologação:
 * "Conexão com certificado de teste. Use só na rede interna." Não fecha e não bloqueia. Com o certificado da CA interna, some.
 */
function showCertificateWarning() {
  const text = environmentAnswer?.certificado;
  if (!text || document.querySelector('.pf-cert-banner')) return;
  const warning = el('div', { class: 'pf-cert-banner', role: 'note' }, [text]);
  const banner = document.querySelector('.pf-env-banner');
  if (banner) banner.after(warning);
  else document.body.prepend(warning);
  document.documentElement.style.setProperty('--pf-env-banner', '60px'); // as duas faixas: 32 + 28 px
}

async function start(path, { focus = false } = {}) {
  // A faixa e a sessão em paralelo: a faixa não atrasa a primeira tela.
  const banner = showEnvironment().then(showCertificateWarning);
  try {
    currentUser = await fetchCurrentUser();
  } catch {
    await banner;
    document.body.dataset.layout = 'login';
    main.replaceChildren(
      stateView('error', 'Não foi possível conectar ao servidor. Verifique a conexão e recarregue a página.', [
        el('a', { href: window.location.pathname }, ['Recarregar']),
      ]),
    );
    return;
  }

  sessionChecked = true;
  const target = path ?? window.location.pathname + window.location.search;
  navigate(target === LOGIN_PATH ? '/' : target, { replace: true, focus, closeMenu: false });
  await banner;
}

start();
