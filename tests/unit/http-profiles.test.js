// F35 fase A — API de perfis de acesso sobre HTTP (sessão real, seed de F35, repositórios em memória). Dados SINTÉTICOS.
// Só quem administra perfis (hoje: ADMIN, P-40) vê e altera; os demais recebem 403.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalRequiredGate } from '../../src/server/core/audit/change-gate.js';
import { withCollaboratorServer } from './../helpers/collaborator-http.js';
import { USERS } from '../helpers/access-world.js';
import { SELF_SALARY_GRANT_MESSAGE } from '../../src/server/core/access/access-admin-service.js';

const DP_MATRIX_WITHOUT_EXPORT = [
  ['collaborators', 'view'],
  ...['view', 'create', 'edit', 'approve'].map((action) => ['personnel-cost', action]), // 1.2-esocial-custo (AA-18)
  ...['view', 'export'].map((action) => ['personnel-cost-individual', action]),
  ['collaborator-termination', 'create'], // 1.1-A1 (Q-T1): o DP desliga; o cadastro é do RH (T-11)
  ['approvals-dp', 'approve'], // 1.1-A1 (T-11): o DP aprova o cadastro do RH
  ['cost-center-mapping', 'view'], // 1.1-A10 (Q2): o DP mantém o DE → PARA
  ['cost-center-mapping', 'edit'],
  ['cost-center-mapping', 'export'],
  ['imports', 'view'],
  ['imports', 'approve'], // b4 (6.8 C7); 1.1-A1 (Q-T1): o DP aprova o lote, não importa
  ['companies', 'view'], // b8 (P-107)
  ['companies', 'edit'],
  ['time-clock-exemption', 'edit'], // ponto (Bruno, 11/12): RH e DP
  ['esocial', 'view'],
  ['esocial', 'create'],
  ['audit', 'view'],
  ['collaborator-cpf', 'view'], // P-83 (assunção)
  ['cost-centers', 'view'], // 1.1-A (P-124)
  ['cost-centers', 'export'],
  ['regime-tags', 'view'], // 1.1-B (P-125)
  ['regime-tags', 'export'],
  ['holidays', 'view'],
  ['holidays', 'export'],
  ['effect-types', 'view'],
  ['effect-types', 'export'],
  ['cost-center-managers', 'view'], // 1.1-C (P-127)
  ['cost-center-managers', 'export'], // QA da C
  ['manager-delegations', 'view'], // 1.1-C4 parte 3 (P-127, assunção)
  ['manager-delegations', 'export'],
  ['approval-matrix', 'view'], // 1.1-C4 parte 4 (assunção)
  ['approval-matrix', 'export'],
  ['org-chart', 'view'], // 1.1-D (G10)
  ['job-titles', 'view'], // 1.1-F8 (P-131)
  ['job-titles', 'export'],
  ['salary', 'view'], // 1.1-S1 (Q-T4)
  ...['time-records', 'absences', 'absence-medical'].map((module) => [module, 'view']), // Tadeu, 10/12
  ['presence-now', 'view'], // ON3-4 (Tadeu, 10/12)
  ['presence-now', 'export'],
  ['rhid-reading', 'view'], // AO-2 (Bruno, 16/12): RH e DP veem; só o DP lê
  ['rhid-reading', 'create'],
].map(([modulo, acao]) => ({ modulo, acao }));

const profileIdByCode = async (get, code) =>
  (await (await get(`/api/grupos?busca=${code}`, 'admin')).json()).itens.find((item) => item.codigo === code).id;

test('F35-TC-040 os 5 perfis: só o ADMIN vê e altera perfis; os demais recebem 403 (inclusive com corpo inválido)', async () => {
  await withCollaboratorServer(async ({ get, send }) => {
    assert.equal((await get('/api/grupos', 'admin')).status, 200);
    const dpId = await profileIdByCode(get, 'DP');
    for (const key of ['rh', 'dp', 'gestor', 'diretoria']) {
      assert.equal((await get('/api/grupos', key)).status, 403, key);
      assert.equal((await get(`/api/grupos/${dpId}`, key)).status, 403, key);
      assert.equal((await send('POST', '/api/grupos', key, {})).status, 403, key);
      assert.equal((await send('PUT', `/api/grupos/${dpId}/situacao`, key, {})).status, 403, key);
      assert.equal((await send('PUT', `/api/grupos/${dpId}/permissoes`, key, 'x', { 'content-type': 'text/plain' })).status, 403, key);
      const me = await (await get('/api/usuarios/me', key)).json();
      assert.equal(me.permissions.includes('access-profiles:view'), false, key); // sem o item de menu
    }

    assert.equal((await get('/api/grupos')).status, 401);
  });
});

test('F35-TC-041 lista no grid: 9 grupos com identidade técnica (sem COLABORADOR; Visualiza salário, Segurança e Gestão de pessoas com o tipo "Decisão do Tadeu, 10/12"), busca e filtro por tipo; o ADMIN pode exportar (P-64)', async () => {
  await withCollaboratorServer(async ({ get }) => {
    const body = await (await get('/api/grupos', 'admin')).json();
    assert.deepEqual(
      body.itens.map((item) => item.codigo),
      ['ADMIN', 'DIRETORIA', 'DP', 'GESTAO_PESSOAS', 'GESTOR', 'GESTOR_AREA', 'RH', 'SEGURANCA', 'VISUALIZA_SALARIO'],
    );
    assert.deepEqual([body.total, body.podeExportar, body.podeCriar], [9, true, true]);
    assert.equal(body.itens[0].tipo, 'oficial');
    const tadeu = await (await get('/api/grupos?filtro.tipo=tadeu', 'admin')).json();
    assert.deepEqual(
      tadeu.itens.map((item) => item.codigo),
      ['GESTAO_PESSOAS', 'SEGURANCA', 'VISUALIZA_SALARIO'],
    );
    const securityId = await profileIdByCode(get, 'SEGURANCA');
    assert.equal((await (await get(`/api/grupos/${securityId}`, 'admin')).json()).tipo, 'Decisão do Tadeu, 10/12');
    assert.equal((await (await get('/api/grupos?filtro.tipo=oficial', 'admin')).json()).total, 6);
    assert.equal((await (await get('/api/grupos?busca=pessoal', 'admin')).json()).total, 1);
    assert.equal((await (await get('/api/grupos?filtro.tipo=criado', 'admin')).json()).total, 0);
  });
});

test('F35-TC-042 novo perfil: todos os erros de uma vez; nome único sem maiúsculas/espaços; detalhe com a matriz vazia', async () => {
  await withCollaboratorServer(async ({ send }) => {
    const empty = await send('POST', '/api/grupos', 'admin', { codigo: '', nome: '' });
    assert.equal(empty.status, 400);
    assert.deepEqual((await empty.json()).erros, [
      { campo: 'codigo', mensagem: 'Informe o código do grupo.' },
      { campo: 'nome', mensagem: 'Informe o nome do grupo.' },
    ]);
    const duplicate = await send('POST', '/api/grupos', 'admin', { codigo: 'OUTRO', nome: '  GESTOR ' });
    assert.deepEqual((await duplicate.json()).erros, [{ campo: 'nome', mensagem: 'Já existe um grupo com este nome.' }]);
    const created = await send('POST', '/api/grupos', 'admin', { codigo: 'auditoria', nome: 'Auditoria interna' });
    assert.equal(created.status, 201);
    const body = await created.json();
    assert.deepEqual([body.codigo, body.ativo, body.oficial, body.podeInativar], ['AUDITORIA', true, false, true]);
    assert.equal(body.matriz.flatMap((entry) => entry.acoes).length, 120); // NSI-364: + situação dos e-mails (1); NSI-12: + leitura do RHiD (2); NSI-12: + presença × ponto da minha equipe (criar); Tadeu (26/11): + organograma provisório (editar); Tadeu, 10/12: + ver CID e anexo do atestado (1); ponto (Bruno, 11/12): + dispensa de registro de ponto (1); Onda 3 / O3-4: + passagens sem ligação (2); Onda 3 / O3-3: + leitura do P2P (2), presentes agora (2), presença × ponto (2) e da minha equipe (2); Onda 3 / O3-2: + painel do gestor (1); Onda 3 / O3-1: + pontos de acesso (3); Onda 2 / B7: + relatório VA/VT × presença (2); Onda 2 / B5: + ponto e ocorrências (2), da minha equipe (2), motivos de justificativa (3); Onda 2 / B3-B4: + tipos de ausência (3), ausências (2), da minha equipe (2), saldos de férias (2); Onda 2 / B2: + ponto (importação) × criar; 1.2-esocial-custo (AA-18): + custo (ver, criar, editar, aprovar) e visão individual (ver, exportar); 1.1-F1: + lista "Aguardando" (ver, editar, aprovar); 1.1-C4 parte 4: + matriz de aprovadores (ver, editar, exportar); 1.1-C4 parte 3: + procurações (ver, criar, editar, exportar); 1.1-C4.2: + aprovações (Diretoria), emenda (ver, criar, exportar), formulário da emenda (editar); // 1.1-A10: DE → PARA (ver, editar, exportar); 1.1-A9: pendências (ver, exportar); // 1.1-A1: + desligamento, minha equipe, aprovações (DP); 1.1-S1 (T-16): + salário da minha equipe
    assert.ok(body.matriz.flatMap((entry) => entry.acoes).every((item) => item.concedida === false));
    const notes = Object.fromEntries(body.matriz.filter((entry) => entry.sensivel).map((entry) => [entry.modulo, entry.avisoSensivel]));
    assert.match(notes['collaborator-cpf'], /CPF completo.*\(P-83\)/);
    assert.match(notes['audit-sensitive'], /\(P-48\)/);
    assert.ok(body.matriz.filter((entry) => !entry.sensivel).every((entry) => !('avisoSensivel' in entry)));
  });
});

test('F35-TC-043 efeito imediato: tirar "exportar" do DP → o próximo CSV do dp.ficticio dá 403 sem novo login; devolver → 200', async () => {
  await withCollaboratorServer(async ({ get, send }) => {
    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp')).status, 200); // sessão do DP aberta
    const dpId = await profileIdByCode(get, 'DP');
    const removed = await send('PUT', `/api/grupos/${dpId}/permissoes`, 'admin', { permissoes: DP_MATRIX_WITHOUT_EXPORT, versao: 1 });
    assert.equal(removed.status, 200);
    assert.deepEqual(
      (({ semMudanca, concedidas, retiradas, versao }) => ({ semMudanca, concedidas, retiradas, versao }))(await removed.json()),
      { semMudanca: false, concedidas: 0, retiradas: 1, versao: 2 },
    );
    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp')).status, 403); // mesma sessão, sem novo login

    const same = await send('PUT', `/api/grupos/${dpId}/permissoes`, 'admin', { permissoes: DP_MATRIX_WITHOUT_EXPORT, versao: 2 });
    assert.deepEqual([(await same.json()).semMudanca], [true]); // salvar sem mudança não grava
    const restored = await send('PUT', `/api/grupos/${dpId}/permissoes`, 'admin', {
      permissoes: [...DP_MATRIX_WITHOUT_EXPORT, { modulo: 'collaborators', acao: 'export' }],
      versao: 2,
    });
    assert.equal(restored.status, 200);
    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp')).status, 200);

    const stale = await send('PUT', `/api/grupos/${dpId}/permissoes`, 'admin', { permissoes: [], versao: 1 });
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).codigo, 'conflito');
  });
});

test('F35-TC-044 inativar o perfil DP: dp.ficticio perde o acesso na próxima requisição; reativar devolve', async () => {
  await withCollaboratorServer(async ({ get, send }) => {
    assert.equal((await get('/api/colaboradores', 'dp')).status, 200);
    const dpId = await profileIdByCode(get, 'DP');
    assert.equal((await send('PUT', `/api/grupos/${dpId}/situacao`, 'admin', { ativo: false, versao: 1 })).status, 200);
    assert.equal((await get('/api/colaboradores', 'dp')).status, 403);
    const again = await send('PUT', `/api/grupos/${dpId}/situacao`, 'admin', { ativo: false, versao: 2 });
    assert.equal((await again.json()).semMudanca, true);
    assert.equal((await send('PUT', `/api/grupos/${dpId}/situacao`, 'admin', { ativo: true, versao: 2 })).status, 200);
    assert.equal((await get('/api/colaboradores', 'dp')).status, 200);
  });
});

test('F35-TC-045 nunca sem administrador: o ADMIN não tira de si "ver" nem "editar" perfis; ADMIN oficial não é inativado', async () => {
  await withCollaboratorServer(async ({ get, send }) => {
    const adminId = await profileIdByCode(get, 'ADMIN');
    for (const removed of ['view', 'edit']) {
      const keep = ['view', 'create', 'edit'].filter((acao) => acao !== removed).map((acao) => ({ modulo: 'access-profiles', acao }));
      const response = await send('PUT', `/api/grupos/${adminId}/permissoes`, 'admin', { permissoes: keep, versao: 1 });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error, 'Pelo menos um grupo ativo precisa administrar os grupos.');
    }

    const deactivate = await send('PUT', `/api/grupos/${adminId}/situacao`, 'admin', { ativo: false, versao: 1 });
    assert.equal(deactivate.status, 400);
    assert.match((await deactivate.json()).error, /Administrador oficial não pode ser inativado/);
    assert.equal((await get('/api/grupos', 'admin')).status, 200); // o administrador continua administrando
  });
});

test('F35-TC-046 D10 recusando (fora de dev/teste): 409 explicando a D10 e nada muda', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const dpId = await profileIdByCode(get, 'DP');
      const response = await send('PUT', `/api/grupos/${dpId}/permissoes`, 'admin', { permissoes: DP_MATRIX_WITHOUT_EXPORT, versao: 1 });
      assert.equal(response.status, 409);
      assert.equal((await response.json()).codigo, 'd10');
      assert.equal((await get('/api/colaboradores/exportar.csv', 'dp')).status, 200);
      assert.equal((await send('POST', '/api/grupos', 'admin', { codigo: 'NOVO', nome: 'Novo' })).status, 409);
    },
    { gate: createApprovalRequiredGate() },
  );
});

test('F35-TC-047 histórico do perfil: "Permissão retirada · Cadastro de colaboradores · exportar: de Sim para Não", por admin', async () => {
  await withCollaboratorServer(async ({ get, send }) => {
    const dpId = await profileIdByCode(get, 'DP');
    await send('PUT', `/api/grupos/${dpId}/permissoes`, 'admin', { permissoes: DP_MATRIX_WITHOUT_EXPORT, versao: 1 });
    const body = await (await get(`/api/grupos/${dpId}/historico`, 'admin')).json();
    assert.equal(body.total, 1);
    assert.deepEqual((({ operacao, quem, aplicadaDireto, mudancas }) => ({ operacao, quem, aplicadaDireto, mudancas }))(body.itens[0]), {
      operacao: 'Permissão retirada',
      quem: 'admin.ficticio',
      aplicadaDireto: true,
      mudancas: [{ campo: 'Cadastro de colaboradores · exportar', antes: 'Sim', depois: 'Não' }],
    });
    assert.equal((await get(`/api/grupos/${dpId}/historico`, 'dp')).status, 403); // DP vê trilha, mas não administra perfis
  });
});

test('F35-TC-048 CSV da lista de perfis (F-07): respeita busca e filtro; BOM, ";" e CRLF; só com "perfis × exportar"', async () => {
  await withCollaboratorServer(async ({ get, send }) => {
    const all = await get('/api/grupos/exportar.csv', 'admin');
    assert.equal(all.status, 200);
    assert.match(all.headers.get('content-type'), /^text\/csv; charset=utf-8/);
    assert.match(all.headers.get('content-disposition'), /^attachment; filename="peopleflow-grupos-\d{4}-\d{2}-\d{2}\.csv"$/);
    const bytes = Buffer.from(await all.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // BOM (o text() do fetch o removeria)
    const lines = bytes.subarray(3).toString('utf8').split('\r\n');
    assert.deepEqual(lines, [
      'Código;Nome;Situação;Tipo',
      'ADMIN;Administrador;Ativo;Oficial (da especificação)',
      'DIRETORIA;Diretoria;Ativo;Oficial (da especificação)',
      'DP;Departamento Pessoal;Ativo;Oficial (da especificação)',
      'GESTAO_PESSOAS;Gestão de pessoas — Tadeu e AAV;Ativo;Decisão do Tadeu, 10/12',
      'GESTOR;Gestor;Ativo;Oficial (da especificação)',
      'GESTOR_AREA;Gestor de área;Ativo;Oficial (da especificação)',
      'RH;Recursos Humanos;Ativo;Oficial (da especificação)',
      'SEGURANCA;Segurança;Ativo;Decisão do Tadeu, 10/12',
      'VISUALIZA_SALARIO;Visualiza salário;Ativo;Decisão do Tadeu, 10/12',
      '',
    ]);
    const filtered = await get('/api/grupos/exportar.csv?busca=pessoal&ordem=nome&direcao=desc', 'admin');
    assert.deepEqual(
      Buffer.from(await filtered.arrayBuffer())
        .subarray(3)
        .toString('utf8')
        .split('\r\n')
        .slice(1),
      ['DP;Departamento Pessoal;Ativo;Oficial (da especificação)', ''],
    );
    assert.equal((await get('/api/grupos/exportar.csv?pagina=2', 'admin')).status, 400); // sem paginação no CSV

    // Sem "exportar": o botão some (podeExportar=false) e a API dá 403; quem nem vê perfis também 403.
    const adminId = await profileIdByCode(get, 'ADMIN');
    const detail = await (await get(`/api/grupos/${adminId}`, 'admin')).json();
    const withoutExport = detail.matriz
      .flatMap((entry) => entry.acoes.filter((item) => item.concedida).map((item) => ({ modulo: entry.modulo, acao: item.acao })))
      .filter((item) => !(item.modulo === 'access-profiles' && item.acao === 'export'));
    assert.equal(
      (await send('PUT', `/api/grupos/${adminId}/permissoes`, 'admin', { permissoes: withoutExport, versao: detail.versao })).status,
      200,
    );
    assert.equal((await (await get('/api/grupos', 'admin')).json()).podeExportar, false);
    assert.equal((await get('/api/grupos/exportar.csv', 'admin')).status, 403);
    for (const key of ['rh', 'dp', 'gestor', 'diretoria']) {
      assert.equal((await get('/api/grupos/exportar.csv', key)).status, 403, key);
    }
  });
});

test('F35-TC-049 histórico: inativar e ativar aparecem como "Inativação" e "Ativação" (coerente com o "Desligamento")', async () => {
  await withCollaboratorServer(async ({ get, send, world }) => {
    const dpId = await profileIdByCode(get, 'DP');
    await send('PUT', `/api/grupos/${dpId}/situacao`, 'admin', { ativo: false, versao: 1 });
    await send('PUT', `/api/grupos/${dpId}/situacao`, 'admin', { ativo: true, versao: 2 });
    const recorded = structuredClone(await world.auditStore.list({ entityType: 'profile', entityId: dpId }));
    const body = await (await get(`/api/grupos/${dpId}/historico`, 'admin')).json();
    assert.deepEqual(
      body.itens.map((item) => [item.operacao, item.mudancas]),
      [
        ['Ativação', [{ campo: 'Situação', antes: 'Inativo', depois: 'Ativo' }]],
        ['Inativação', [{ campo: 'Situação', antes: 'Ativo', depois: 'Inativo' }]],
      ],
    );
    // O nome é só da EXIBIÇÃO (mapeado na leitura): a trilha gravada continua "update" e não muda ao ser lida (append-only).
    assert.deepEqual(
      recorded.map((entry) => [entry.operation, entry.before.active, entry.after.active]),
      [
        ['update', true, false],
        ['update', false, true],
      ],
    );
    assert.deepEqual(await world.auditStore.list({ entityType: 'profile', entityId: dpId }), recorded);
  });
});

test('F35-TC-050 b6: /api/perfis não existe mais; o endereço antigo de tela /perfis… leva a /grupos… (301, com a query)', async () => {
  await withCollaboratorServer(async ({ get }) => {
    assert.equal((await get('/api/perfis', 'admin')).status, 404);
    assert.equal((await get('/api/grupos', 'admin')).status, 200);
    for (const [from, to] of [
      ['/perfis', '/grupos'],
      ['/perfis/novo', '/grupos/novo'],
      ['/perfis/abc-123?x=1', '/grupos/abc-123?x=1'],
    ]) {
      const response = await get(from, 'admin', { redirect: 'manual' });
      assert.equal(response.status, 301, from);
      assert.equal(response.headers.get('location'), to, from);
    }

    assert.equal((await get('/perfisx', 'admin', { redirect: 'manual' })).status, 404); // só o prefixo exato
  });
});

test('F35-TC-051 Q-T4 (substitui a P-87): a API recusa (400) dar salário a um grupo do qual quem pede faz parte; salário e "Grupos × editar" convivem; dar a outro grupo vai ao acesso sensível', async () => {
  const granted = (detail) =>
    detail.matriz.flatMap((entry) =>
      entry.acoes.filter((item) => item.concedida).map((item) => ({ modulo: entry.modulo, acao: item.acao })),
    );
  await withCollaboratorServer(async ({ get, send, world }) => {
    // 1.1-S1 (Q-T4): o seed dá "Salário × ver" ao ADMIN; aqui um ADMIN sem a permissão, que tenta dá-la ao próprio grupo.
    await world.store.removeGrant({ profileId: world.profileIds.get('ADMIN'), module: 'salary', action: 'view' });
    const adminId = await profileIdByCode(get, 'ADMIN');
    const before = await (await get(`/api/grupos/${adminId}`, 'admin')).json();
    for (const modulo of ['salary', 'salary-team']) {
      const permissoes = [...granted(before), { modulo, acao: 'view' }];
      const response = await send('PUT', `/api/grupos/${adminId}/permissoes`, 'admin', { permissoes, versao: before.versao });
      assert.equal(response.status, 400, modulo);
      const body = await response.json();
      assert.deepEqual([body.error, body.campo, body.codigo], [SELF_SALARY_GRANT_MESSAGE, 'permissoes', 'self-salary-grant'], modulo);
    }

    const after = await (await get(`/api/grupos/${adminId}`, 'admin')).json();
    assert.deepEqual([after.versao, granted(after)], [before.versao, granted(before)]); // nada gravado
    // Incluir a si mesmo num grupo com salário (o DP) também é recusado.
    const dpId = await profileIdByCode(get, 'DP');
    const self = await send('PUT', `/api/grupos/${dpId}/pessoas`, 'admin', { usuario: USERS.admin.id, incluir: true });
    assert.equal(self.status, 400);
    assert.equal((await self.json()).codigo, 'self-salary-grant');

    // Sem segregação: o DP (com "Salário × ver") pode também administrar os grupos.
    const permissoes = [
      ...DP_MATRIX_WITHOUT_EXPORT,
      { modulo: 'access-profiles', acao: 'view' },
      { modulo: 'access-profiles', acao: 'edit' },
    ];
    assert.equal((await send('PUT', `/api/grupos/${dpId}/permissoes`, 'admin', { permissoes, versao: 1 })).status, 200);
    assert.equal(await world.authorizer.can({ userId: USERS.dp.id }, 'salary', 'view'), true);
    assert.equal(await world.authorizer.can({ userId: USERS.dp.id }, 'access-profiles', 'edit'), true);
  });

  // Dar salário a um grupo do qual o ADMIN não faz parte: permitido, como pedido de acesso sensível (DIRETORIA, P-93).
  await withCollaboratorServer(
    async ({ get, send }) => {
      const gestorId = await profileIdByCode(get, 'GESTOR');
      const detail = await (await get(`/api/grupos/${gestorId}`, 'admin')).json();
      const permissoes = [...granted(detail), { modulo: 'salary', acao: 'view' }];
      const sent = await send('PUT', `/api/grupos/${gestorId}/permissoes`, 'admin', { permissoes, versao: detail.versao });
      assert.equal(sent.status, 202);
      const { aprovacao } = await sent.json();
      assert.equal((await get(`/api/aprovacoes/${aprovacao}`, 'rh')).status, 404); // o RH não decide acesso sensível
      const view = await (await get(`/api/aprovacoes/${aprovacao}`, 'diretoria')).json();
      assert.equal(view.etapas[0].aprovador, 'Aprovação de acesso sensível');
    },
    { writable: true, queue: true },
  );
});

test('F35-TC-052 b6: a trilha gravada antes da troca de nome continua no histórico do grupo (nada é reescrito)', async () => {
  await withCollaboratorServer(async ({ get, world }) => {
    const dpId = await profileIdByCode(get, 'DP');
    // Item como a fase A gravava (entidade "profile", módulo técnico "access-profiles"): a trilha não muda no b6.
    await world.audit.record({
      actorUserId: USERS.admin.id,
      operation: 'grant',
      entityType: 'profile',
      entityId: dpId,
      after: { profileId: dpId, module: 'access-profiles', action: 'view' },
      correlationId: 'antes-do-b6',
      context: { gate: 'provisional-direct', actorLogin: 'admin.ficticio' },
    });
    const body = await (await get(`/api/grupos/${dpId}/historico`, 'admin')).json();
    assert.equal(body.total, 1);
    assert.deepEqual(body.itens[0].mudancas, [{ campo: 'Grupos de usuários · ver', antes: 'Não', depois: 'Sim' }]);
    assert.equal(body.itens[0].quem, 'admin.ficticio');
    const stored = await world.audit.list({ entityId: dpId });
    assert.deepEqual([stored[0].entityType, stored[0].after.module], ['profile', 'access-profiles']);
  });
});
