// F39 — detalhe, cadastrar, editar e desligar no navegador real (Edge), sobre o servidor real (PF_ENV=test, políticas de
// TESTE) e o banco de TESTE pf_test_e2e. 1.1-A1 (T-11, Q-T1): o RH (e2e.rh) cadastra e altera e o DP (e2e.dp, outra sessão)
// aprova; o DP desliga e o RH aprova. Os testes só criam e alteram colaboradores próprios (matrícula E2E-...), apagados no
// fim. UM clique = UM clique; sem retry.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession, submitViaApi } from './e2e-approvals.js';
import { fictitiousCpf } from '../helpers/collaborator-fixtures.js';

const errors = new WeakMap();
const expected = new WeakMap();

const SENT = 'Enviado para aprovação. O cadastro só muda depois de aprovado.';
/** Sessão do DP (outra área: quem gerou não aprova — D51; o DP aprova o cadastro do RH, T-11), aberta uma vez. */
let dp;
test.beforeAll(async ({ browser }, testInfo) => {
  dp = await openSession(browser, 'e2e.dp', testInfo.project.use.baseURL);
});

// Os colaboradores criados aqui (E2E-...) saem no fim: a lista do F38 conta só os 30 do seed, em qualquer ordem de execução.
test.afterAll(async () => {
  await dp?.close();
  await deleteE2ECollaborators();
});

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me']); // 401 ao verificar a sessão antes do login
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const where = `${message.text()} ${message.location().url}`;
    if (!expected.get(page).some((fragment) => where.includes(fragment))) errors.get(page).push(where);
  });
  page.on('pageerror', (error) => errors.get(page).push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(errors.get(page), 'erros de console/página').toEqual([]);
});

let sequence = 0;
const newRegistration = () => `E2E-${Date.now().toString(36)}-${(sequence += 1)}`;
/** CPF FICTÍCIO próprio deste arquivo (faixa 60000+; um só worker, e o setup apaga os E2E-... a cada execução). */
const newCpf = () => fictitiousCpf(60_000 + sequence);

async function signIn(page, login = 'e2e.rh') {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/**
 * Cria um colaborador pela API com a sessão do RH, de DENTRO da página (como a tela faz): o cookie __Host- é Secure e só
 * o navegador o envia em http://127.0.0.1 (contexto seguro). 1.1-A1: o cadastro vira pedido e o DP aprova (outra sessão).
 */
async function createViaApi(page, overrides = {}) {
  const registration = newRegistration();
  const data = {
    cpf: newCpf(),
    empresa: 'FIC-01',
    nome: `Pessoa ${registration}`,
    centroCusto: '01.02.02.04',
    departamento: 'Armazenagem',
    turno: '1º turno',
    matricula: registration,
    admissao: '2025-04-01',
    funcao: 'Conferente',
    vinculo: 'CLT',
    unidade: 'Unidade Teste',
    situacao: 'ativo',
    ...overrides,
  };
  const requestId = await submitViaApi(page, 'POST', '/api/colaboradores', data);
  const { registro } = await dp.decide(requestId);
  const body = await page.evaluate(async (id) => (await fetch(`/api/colaboradores/${id}`)).json(), registro);
  return { ...body, registration, name: data.nome };
}

test.describe('RH mantém o cadastro, o DP aprova (T-11)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
  });

  test('cadastrar pela lista: erro do servidor no campo, aviso D10 antes de salvar, detalhe e volta com o filtro', async ({ page }) => {
    expected.get(page).push('status of 400');
    await page.goto('/colaboradores?filtro.situacao=afastado');
    await expect(page.locator('.pf-grid-table')).toBeVisible();
    await page.getByRole('link', { name: 'Novo colaborador' }).click();
    await expect(page).toHaveURL(/\/colaboradores\/novo$/);
    await expect(page).toHaveTitle('Novo colaborador · PeopleFlow');
    const notice = page.locator('.pf-d10');
    await expect(notice).toContainText('A alteração vai para aprovação e só vale depois de aprovada; quem gerou não aprova.');
    await expect(notice).toContainText(
      'Cargo (função) e centro de custo: o gestor do centro de custo (sem gestor, o DP). Os demais dados: o DP.',
    );

    // Formulário vazio: TODOS os erros de uma vez, resumo no topo com links e foco no primeiro campo com erro.
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    const summary = page.locator('.pf-form-errors');
    // 1.1-B (46): o regime vem da lista e já começa em CLT — não é mais um campo vazio.
    await expect(summary).toContainText('Corrija os 9 campos indicados:');
    await expect(summary.getByRole('link')).toHaveText([
      'Informe o CPF.',
      'Informe o código da empresa.',
      'Informe o nome.',
      'Informe a matrícula.',
      'Informe a data de admissão.',
      'Informe a função.',
      'Informe o centro de custo.',
      'Informe o departamento.',
      'Informe o turno.',
    ]);
    await expect(page.getByLabel('CPF')).toBeFocused();
    for (const label of ['CPF', 'Código da empresa', 'Nome', 'Matrícula', 'Admissão', 'Função', 'Centro de custo', 'Turno']) {
      await expect(page.getByLabel(label)).toHaveAttribute('aria-invalid', 'true');
    }

    await expect(page.locator('#pf-campo-admissao-erro')).toHaveText('Informe a data de admissão.');
    await summary.getByRole('link', { name: 'Informe o turno.' }).click();
    await expect(page.getByLabel('Turno')).toBeFocused(); // o resumo leva ao campo
    // 1.1-B (46): regime escolhido da lista — CLT e as etiquetas ativas do RH (PJ e Terceiro, fictícias).
    await expect(page.getByLabel('Regime de contratação')).toHaveValue('CLT');
    await expect(page.getByLabel('Regime de contratação').locator('option')).toHaveText(['CLT', 'PJ', 'Terceiro']);

    const registration = newRegistration();
    const cpf = newCpf();
    await page.getByLabel('Matrícula').fill(registration);
    await expect(page.locator('#pf-campo-matricula-erro')).toBeHidden(); // some ao corrigir (B7)
    await page.getByLabel('CPF').fill(`${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`); // com pontuação
    await page.getByLabel('Código da empresa').fill('FIC-02');
    await page.getByLabel('Nome').fill(`Pessoa ${registration}`);
    await page.getByLabel('Admissão').fill('2025-03-10');
    await page.getByLabel('Função').fill('Conferente');
    await page.getByLabel('Regime de contratação').selectOption('PJ');
    await page.getByLabel('Centro de custo').fill('02.01.02.04'); // QA da C: código da cópia (a lista sugere enquanto digita);
    await page.getByLabel('Departamento').fill('Expedição');
    await page.getByLabel('Turno').fill('2º turno');
    await page.getByRole('button', { name: 'Cadastrar' }).click();

    // b1: o cadastro novo ainda não existe — a tela abre o pedido; o DP aprova (T-11); depois o colaborador existe.
    await expect(page.locator('.pf-flash')).toHaveText(SENT);
    await expect(page).toHaveURL(/\/aprovacoes\/[A-Za-z0-9-]+$/);
    await expect(page.locator('h1')).toHaveText(`Colaborador Pessoa ${registration} (matrícula ${registration})`);
    await expect(page.getByText('Você gerou este pedido: outra pessoa precisa decidi-lo (D51).')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
    await dp.decide(page.url().split('/').at(-1));
    await page.reload();
    await page.getByRole('link', { name: 'Abrir o colaborador' }).click();
    await expect(page.locator('h1')).toHaveText(`Colaborador Pessoa ${registration}`);
    // O RH vê o CPF formatado (P-83).
    await expect(page.locator('.pf-ficha')).toContainText(`${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`);
    await expect(page).toHaveTitle('Colaborador · PeopleFlow'); // a aba nunca repete o id
    await expect(page.locator('.pf-ficha')).toContainText('10/03/2025');
    await page.getByRole('link', { name: '‹ Voltar à lista' }).click();
    await expect(page).toHaveURL(/\/colaboradores\?filtro\.situacao=afastado$/);
  });

  test('editar: fica pendente (sem "Editar" até a decisão); aprovado, o detalhe mostra a nova situação', async ({ page }) => {
    const created = await createViaApi(page);
    await page.goto(`/colaboradores/${created.id}`);
    await page.getByRole('link', { name: 'Editar' }).click();
    await expect(page).toHaveTitle('Editar colaborador · PeopleFlow');
    await page.getByLabel('Situação').selectOption('afastado');
    await page.getByLabel('Função').selectOption('Porteiro'); // 1.1-ajustes-rh: na edição, escolhida da lista
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText(SENT);
    await expect(page.getByText('Alteração esperando aprovação.')).toBeVisible();
    await expect(page.locator('.pf-ficha')).toContainText('Ativo'); // ainda não mudou
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0); // P-92: outra só depois da decisão
    await dp.approveAll();
    await page.reload();
    await expect(page.locator('.pf-ficha')).toContainText('Afastado');
    await expect(page.locator('.pf-ficha')).toContainText('Porteiro');
  });

  test('1.1-C2 (Q-T5): o Nível no cadastro — escolhido no formulário, vai para aprovação como a função e aparece no detalhe', async ({
    page,
  }) => {
    const created = await createViaApi(page);
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.locator('.pf-ficha')).toContainText('Sem nível');
    await page.getByRole('link', { name: 'Editar' }).click();
    await page.getByLabel('Nível (opcional)').selectOption('Pleno');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText(SENT);
    await dp.approveAll();
    await page.reload();
    await expect(page.locator('.pf-ficha')).toContainText('Pleno');
  });

  test('desligar (o DP pede, o RH aprova — Q-T1): confirmação (Esc cancela e devolve o foco); depois sem "Desligar"', async ({
    page,
    browser,
  }, testInfo) => {
    const created = await createViaApi(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, 'e2e.dp');
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0); // o DP não edita o cadastro (T-11)
    // ponto (Bruno, 11/12): o DP também vê a regra da dispensa de registro de ponto; aqui, a do desligamento
    await expect(page.locator('.pf-detail > .pf-d10').filter({ hasText: 'Desligamento:' })).toContainText(
      'Desligamento: o gestor do centro de custo e o RH aprovam (sem gestor, só o RH).',
    );
    const open = page.locator('.pf-detail-actions').getByRole('button', { name: 'Desligar' });
    await open.click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toContainText(`Desligar ${created.name} (matrícula ${created.registration})?`);
    await expect(dialog.locator('.pf-d10')).toContainText('só vale depois de aprovada');
    // QA da A1 (a): no diálogo, a regra do desligamento (não a do cadastro).
    await expect(dialog.locator('.pf-d10')).toContainText(
      'Desligamento: o gestor do centro de custo e o RH aprovam (sem gestor, só o RH).',
    );
    await expect(dialog.locator('.pf-d10')).not.toContainText('Cargo (função)');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();

    await open.click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Desligar' }).click();
    await expect(page.getByText('Desligamento enviado para aprovação. O cadastro só muda depois de aprovado.')).toBeVisible();
    await expect(page.locator('.pf-ficha')).toContainText('Ativo');
    const rh = await openSession(browser, 'e2e.rh', testInfo.project.use.baseURL);
    try {
      await rh.approveAll(); // sem gestor no centro de custo, o desligamento vai só ao RH (P-134)
      await page.reload();
      await expect(page.locator('.pf-ficha')).toContainText('Desligado');
      await expect(page.locator('.pf-detail-actions').getByRole('button', { name: 'Desligar' })).toHaveCount(0);
      // QA da A1 (d): o RH, que edita o cadastro, não vê "Editar"; o endereço direto e a API recusam (409).
      await rh.page.goto(`/colaboradores/${created.id}`);
      await expect(rh.page.locator('.pf-ficha')).toContainText('Desligado');
      await expect(rh.page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
      await rh.page.goto(`/colaboradores/${created.id}/editar`);
      await expect(rh.page.getByText('Colaborador desligado não pode ser alterado.')).toBeVisible();
      const refused = await rh.page.evaluate(async (id) => {
        const current = await (await fetch(`/api/colaboradores/${id}`)).json();
        const response = await fetch(`/api/colaboradores/${id}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ turno: 'Noturno', versao: current.versao }),
        });
        return { status: response.status, error: (await response.json()).error };
      }, created.id);
      expect(refused).toEqual({ status: 409, error: 'Colaborador desligado não pode ser alterado.' });
    } finally {
      await rh.close();
    }
  });

  test('duas abas editando o mesmo colaborador: a segunda é bloqueada até decidir a primeira (P-92) e leva ao pedido', async ({
    page,
    context,
  }) => {
    expected.get(page).push('status of 409');
    const created = await createViaApi(page);
    const other = await context.newPage();
    await page.goto(`/colaboradores/${created.id}/editar`);
    await other.goto(`/colaboradores/${created.id}/editar`);
    await expect(other.getByLabel('Função')).toHaveValue('Conferente');
    await page.getByLabel('Função').selectOption('Porteiro');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText(SENT);

    // A segunda aba não tem o verificador de console (o 409 dela é o comportamento esperado).
    await other.getByLabel('Função').selectOption('Motorista');
    await other.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(
      other.getByText('Já existe uma alteração deste registro esperando aprovação. Aguarde a decisão antes de enviar outra.'),
    ).toBeVisible();
    await other.getByRole('link', { name: 'Ver o pedido pendente' }).click();
    await expect(other.locator('main')).toContainText('Porteiro');
    await other.close();
    await dp.approveAll();
  });

  test('colaborador inexistente: "não encontrado" com volta à lista', async ({ page }) => {
    expected.get(page).push('status of 404');
    await page.goto('/colaboradores/nao-existe');
    await expect(page.getByText('Colaborador não encontrado.')).toBeVisible();
    await expect(page.getByRole('link', { name: '‹ Voltar à lista' })).toBeVisible();
  });
});

test.describe('permissões do cadastro (F39, P-51)', () => {
  test('DP vê o detalhe sem "Novo" nem "Editar" (o cadastro é do RH, T-11), com "Desligar"; /novo diz sem permissão', async ({ page }) => {
    await signIn(page);
    const created = await createViaApi(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, 'e2e.dp');
    await page.goto('/colaboradores');
    await expect(page.locator('.pf-grid-table')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Novo colaborador' })).toHaveCount(0);
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.locator('h1')).toHaveText(`Colaborador ${created.name}`);
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Desligar' })).toHaveCount(1);
    await page.goto('/colaboradores/novo');
    await expect(page.getByText('Você não tem permissão para cadastrar colaboradores.')).toBeVisible();
  });

  test('ADMIN vê o CPF mascarado no detalhe e na lista, sem ordenar nem filtrar por ele (P-83)', async ({ page }) => {
    await signIn(page);
    const created = await createViaApi(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, 'e2e.admin');
    await page.goto(`/colaboradores/${created.id}`);
    const digits = created.cpf.replace(/\D/g, '');
    const masked = `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
    await expect(page.locator('.pf-ficha')).toContainText(masked);
    await expect(page.locator('main')).not.toContainText(digits.slice(0, 3) + '.' + digits.slice(3, 6));
    await page.goto(`/colaboradores?busca=${encodeURIComponent(created.registration)}`);
    await expect(page.locator('.pf-grid-table tbody tr')).toHaveCount(1);
    await expect(page.locator('.pf-grid-table tbody td[data-label="CPF"]')).toHaveText(masked);
    await expect(page.getByRole('button', { name: /^CPF/ })).toHaveCount(0); // sem ordenar pelo CPF
  });

  test('GESTOR, colaborador fora da sua equipe (Q-T2): "não encontrado" (404), nada do colaborador aparece', async ({ page }) => {
    expected.get(page).push('status of 404');
    await signIn(page);
    const created = await createViaApi(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, 'e2e.gestor');
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.getByText('Colaborador não encontrado.')).toBeVisible();
    await expect(page.locator('main')).not.toContainText(created.registration);
    // O Gestor tem a lista da sua equipe (Q-T2): o caminho de volta é a lista.
    await expect(page.getByRole('link', { name: '‹ Voltar à lista' })).toBeVisible();
  });
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /** Sem rolagem horizontal, alvos de 44 px e uma coluna (todos os blocos alinhados à mesma margem esquerda). */
  const layout = (page, blocks) =>
    page.evaluate((selector) => {
      const targets = [...document.querySelectorAll('main button, main input, main select, main a.pf-button, main .pf-form-errors a')];
      // 1.1-F2: campo escondido (Prestadora com regime CLT) não conta como coluna
      const visible = [...document.querySelectorAll(selector)].filter((node) => node.getBoundingClientRect().width > 0);
      const lefts = new Set(visible.map((node) => Math.round(node.getBoundingClientRect().left)));
      return {
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        small: targets.filter((node) => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.height < 44;
        }).length,
        columns: lefts.size,
      };
    }, blocks);

  test('formulário (com erros) e detalhe: uma coluna, 44 px, sem rolagem horizontal', async ({ page }) => {
    expected.get(page).push('status of 400');
    await signIn(page);
    await page.goto('/colaboradores/novo');
    await expect(page.getByRole('button', { name: 'Cadastrar' })).toBeVisible();
    expect(await layout(page, '.pf-field')).toEqual({ overflow: false, small: 0, columns: 1 });
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.locator('.pf-form-errors')).toBeVisible();
    expect(await layout(page, '.pf-field')).toEqual({ overflow: false, small: 0, columns: 1 });

    const created = await createViaApi(page, { funcao: 'Coordenadora de Logística e Planejamento Operacional Regional' });
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.locator('.pf-ficha')).toBeVisible();
    // Detalhe em uma coluna (ficha em blocos, Tadeu 26/11): um campo embaixo do outro.
    expect(await layout(page, '.pf-ficha .pf-campo')).toEqual({ overflow: false, small: 0, columns: 1 });
  });
});

test.describe('lista a 1140 px com texto longo (QA de 09/10/2026; QA da A9)', () => {
  test('em 1.140 px e em 1.440 px vira cartões (12 colunas não cabem; regra do zoom, Tadeu 26/11); em 2.200 px, tabela: datas, cabeçalhos e botão não quebram; sem rolagem na página; paginação inteira', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1140, height: 900 });
    await signIn(page);
    await createViaApi(page, { funcao: 'Coordenadora de Logística e Planejamento Operacional Regional da Unidade', vinculo: 'Terceiro' });
    await page.goto('/colaboradores?tamanho=10');
    await expect(page.locator('.pf-grid-table')).toBeVisible();
    // QA da A9: em 1.140 px a lista não cabe e vira cartões — nada escondido atrás da coluna Ações; sem rolagem na página.
    await expect(page.locator('.pf-grid')).toHaveClass(/pf-grid--cards/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator('.pf-grid')).toHaveClass(/pf-grid--cards/); // a coluna Ações fixa não cobre mais as últimas colunas
    await page.setViewportSize({ width: 2200, height: 900 });
    await expect(page.locator('.pf-grid')).not.toHaveClass(/pf-grid--cards/);
    const report = await page.evaluate(() => {
      const lines = (node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top))).size;
      };
      const next = [...document.querySelectorAll('.pf-grid-pages button')].at(-1).getBoundingClientRect();
      return {
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        headers: [...document.querySelectorAll('.pf-grid-sort')].map((button) => lines(button.firstChild)), // só o texto (o ícone fica em outra altura)
        dates: [...document.querySelectorAll('.pf-grid-table td.pf-grid-nowrap')].map(lines),
        actions: [...document.querySelectorAll('.pf-grid-row-action a')].map((link) => lines(link.firstChild)), // texto visível (a matrícula oculta é só para leitor de tela)
        wrap: getComputedStyle(document.querySelector('.pf-grid-table td')).overflowWrap,
        nextInside: next.right <= document.documentElement.clientWidth && next.left >= 0,
      };
    });
    expect(report.pageOverflow).toBe(false);
    expect(new Set(report.headers)).toEqual(new Set([1]));
    expect(new Set(report.dates)).toEqual(new Set([1]));
    expect(new Set(report.actions)).toEqual(new Set([1]));
    expect(report.wrap).toBe('normal');
    expect(report.nextInside).toBe(true);
  });
});

test.describe('1.1-F2: Prestadora só para PJ e Terceiro', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
  });

  test('o campo aparece só com Terceiro/PJ; o detalhe mostra a prestadora (e não aparece para CLT)', async ({ page }) => {
    await page.goto('/colaboradores/novo');
    const provider = page.getByLabel('Prestadora (opcional)');
    await expect(provider).toBeHidden(); // CLT, o padrão
    await page.getByLabel('Regime de contratação').selectOption('Terceiro');
    await expect(provider).toBeVisible();
    await page.getByLabel('Regime de contratação').selectOption('CLT');
    await expect(provider).toBeHidden();

    const third = await createViaApi(page, { vinculo: 'Terceiro', prestadora: 'Prestadora Fictícia E2E' });
    await page.goto(`/colaboradores/${third.id}`);
    await expect(page.locator('.pf-ficha dt:has-text("Prestadora") + dd')).toHaveText('Prestadora Fictícia E2E');
    const clt = await createViaApi(page);
    await page.goto(`/colaboradores/${clt.id}`);
    await expect(page.locator('.pf-ficha')).toContainText('Regime de contratação');
    await expect(page.locator('.pf-ficha dt', { hasText: 'Prestadora' })).toHaveCount(0);
  });
});
