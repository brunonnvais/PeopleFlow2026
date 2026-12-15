// F39 — detalhe, cadastrar, editar e desligar sobre HTTP (sessão real, seed de F35, repositórios em memória).
// 1.1-A1 (T-11, Q-T1): o RH cadastra e altera; o DP desliga; ADMIN e DIRETORIA só leem; GESTOR só a equipe (Q-T2). Dados
// FICTÍCIOS. Chave CPF + empresa
// (v2.4, D55); unidade opcional = política de TESTE (P-34). CPF sem máscara só para DP e RH (P-83, assunção).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalRequiredGate } from '../../src/server/core/audit/change-gate.js';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';
import { fictitiousCpf, payrollApiFields } from '../helpers/collaborator-fixtures.js';
import { formatCpf } from '../../src/server/core/shared/values.js';

const NEW = {
  ...payrollApiFields(100, { cpf: formatCpf(fictitiousCpf(100)), nome: 'Pessoa Fictícia Nova' }),
  matricula: 'N-0100',
  admissao: '2025-02-03',
  funcao: 'Conferente',
  vinculo: 'CLT',
  unidade: 'Unidade Norte',
  situacao: 'ativo',
};

test('F39-TC-050 detalhe: ADMIN, RH e DP veem (o RH edita, o DP desliga); GESTOR fora da equipe 404; inexistente 404; sem sessão 401', async () => {
  await withCollaboratorServer(async ({ get }) => {
    const dp = await (await get('/api/colaboradores/c2', 'dp')).json();
    assert.deepEqual(dp, {
      id: 'c2',
      cpf: '000.000.002-72',
      podeVerCpf: true,
      empresa: 'FIC-01',
      nome: 'Pessoa Fictícia 002',
      matricula: 'T-002',
      admissao: '2024-03-01',
      funcao: 'Função',
      nivel: null, // 1.1-C2
      vinculo: 'CLT',
      centroCusto: '01.02.02.04',
      departamento: 'Armazenagem',
      turno: '1º turno',
      unidade: 'Unidade A',
      prestadora: null, // 1.1-F2
      dispensadoPonto: false, // ponto (Bruno, 11/12)
      situacao: 'afastado',
      versao: 1,
      podeEditar: false, // 1.1-A1 (T-11): o DP não altera o cadastro (aprova)...
      podeDesligar: true, // ...e desliga (Q-T1)
      aprovacaoPendente: null,
      podeEditarDispensaPonto: true, // ponto (Bruno, 11/12): o DP marca a dispensa
      salario: null, // 1.1-S1 (Q-T4): o DP vê salário; c2 não tem salário cadastrado
    });
    for (const [key, cpf, podeVerCpf, podeEditar] of [
      ['admin', '***.000.002-**', false, false],
      ['rh', '000.000.002-72', true, true], // 1.1-A1 (T-11): o RH altera
    ]) {
      const response = await get('/api/colaboradores/c2', key);
      assert.equal(response.status, 200, key);
      const body = await response.json();
      assert.deepEqual([body.podeEditar, body.podeDesligar, body.cpf, body.podeVerCpf], [podeEditar, false, cpf, podeVerCpf], key);
      if (!podeVerCpf) assert.ok(!JSON.stringify(body).includes(fictitiousCpf(2)), key);
    }

    // 1.1-A1 (Q-T2): o GESTOR só vê a equipe; fora dela (aqui, sem centro de custo no registro), "não encontrado".
    assert.equal((await get('/api/colaboradores/c2', 'gestor')).status, 404);
    const diretoria = await (await get('/api/colaboradores/c2', 'diretoria')).json(); // P-85: só leitura, CPF mascarado
    assert.deepEqual(
      [diretoria.podeEditar, diretoria.podeDesligar, diretoria.podeVerCpf, diretoria.cpf],
      [false, false, false, '***.000.002-**'],
    );
    assert.equal((await get('/api/colaboradores/nao-existe', 'dp')).status, 404);
    assert.equal((await get('/api/colaboradores/c2')).status, 401);
  });
});

test('F39-TC-051 RH cadastra (1.1-A1, T-11): 201 com o detalhe; passa pelo portão D10 (provisório) e aparece na lista', async () => {
  await withCollaboratorServer(
    async ({ get, send, world }) => {
      const response = await send('POST', '/api/colaboradores', 'rh', NEW);
      assert.equal(response.status, 201);
      const body = await response.json();
      assert.deepEqual(
        { ...body, id: undefined },
        {
          ...NEW,
          id: undefined,
          nivel: null,
          prestadora: null,
          dispensadoPonto: false,
          podeVerCpf: true,
          versao: 1,
          podeEditar: true,
          podeDesligar: false,
        }, // 1.1-C2; 1.1-F2; ponto
      );
      assert.equal(world.gateRequests.at(-1).operation, 'create');
      const list = await (await get('/api/colaboradores?busca=N-0100', 'rh')).json();
      assert.equal(list.total, 1);
    },
    { writable: true },
  );
});

test('F39-TC-052 validação no servidor: campo obrigatório, data, campo fora do cadastro, chave repetida, situação inicial', async () => {
  await withCollaboratorServer(
    async ({ send }) => {
      const expect = async (body, status, fields) => {
        const response = await send('POST', '/api/colaboradores', 'rh', body);
        assert.equal(response.status, status, JSON.stringify(body));
        const json = await response.json();
        for (const [key, value] of Object.entries(fields)) assert.equal(json[key], value);
      };
      await expect({ ...NEW, matricula: '  ' }, 400, { campo: 'matricula' });
      await expect({ ...NEW, admissao: '31/02/2025' }, 400, { campo: 'admissao' });
      await expect({ ...NEW, salario: '1000' }, 400, { campo: 'salario' }); // fora do cadastro
      await expect({ ...NEW, cpf: '123.456.789-00' }, 400, { campo: 'cpf' });
      await expect({ ...NEW, situacao: 'desligado' }, 422, { pergunta: 'P-37' }); // cadastro já desligado: pendente
      await expect({ ...NEW, cpf: fictitiousCpf(1) }, 409, { campo: 'cpf' }); // chave CPF + empresa repetida (D55)
      await expect({ ...NEW, matricula: 'T-001', cpf: fictitiousCpf(101) }, 201, {}); // matrícula não é a chave
      await expect({ ...NEW, unidade: '' }, 201, {}); // unidade opcional = POLÍTICA DE TESTE (P-34)
    },
    { writable: true },
  );
});

test('F39-TC-053 só o RH cadastra/altera e só o DP desliga; sem sessão 401; outra origem 403 (CSRF); corpo não JSON 415', async () => {
  await withCollaboratorServer(
    async ({ send }) => {
      // 1.1-A1 (T-11, Q-T1): o RH cadastra e altera; o DP desliga.
      for (const key of ['admin', 'dp', 'gestor', 'diretoria']) {
        assert.equal((await send('POST', '/api/colaboradores', key, NEW)).status, 403, key);
        assert.equal((await send('PUT', '/api/colaboradores/c1', key, { funcao: 'X', versao: 1 })).status, 403, key);
      }
      for (const key of ['admin', 'rh', 'gestor', 'diretoria']) {
        assert.equal((await send('POST', '/api/colaboradores/c1/desligar', key, { versao: 1 })).status, 403, key);
      }

      assert.equal((await send('POST', '/api/colaboradores', null, NEW)).status, 401);
      assert.equal((await send('POST', '/api/colaboradores', 'rh', NEW, { origin: 'https://outro-site.example' })).status, 403);
      assert.equal((await send('POST', '/api/colaboradores', 'rh', NEW, { 'content-type': 'text/plain' })).status, 415);
      assert.equal((await send('DELETE', '/api/colaboradores/c1', 'dp')).status, 405); // excluir não existe
    },
    { writable: true },
  );
});

test('F39-TC-054 editar com versão; versão desatualizada 409; ativo ↔ afastado; desligado não é alterado (409, QA da A1 d)', async () => {
  await withCollaboratorServer(
    async ({ send }) => {
      const first = await send('PUT', '/api/colaboradores/c1', 'rh', { funcao: 'Operador', situacao: 'afastado', versao: 1 });
      assert.equal(first.status, 200);
      assert.deepEqual((({ funcao, situacao, versao }) => ({ funcao, situacao, versao }))(await first.json()), {
        funcao: 'Operador',
        situacao: 'afastado',
        versao: 2,
      });
      const stale = await send('PUT', '/api/colaboradores/c1', 'rh', { funcao: 'Outra', versao: 1 });
      assert.equal(stale.status, 409);
      assert.equal((await stale.json()).codigo, 'conflito');
      assert.equal((await send('PUT', '/api/colaboradores/c1', 'rh', { funcao: 'Outra' })).status, 400); // sem versão
      assert.equal((await send('PUT', '/api/colaboradores/c1', 'rh', { situacao: 'desligado', versao: 2 })).status, 400); // use "desligar"

      assert.equal((await send('POST', '/api/colaboradores/c3/desligar', 'dp', { versao: 1 })).status, 200);
      for (const body of [
        { situacao: 'ativo', versao: 2 },
        { turno: 'Noturno', versao: 2 },
      ]) {
        const refused = await send('PUT', '/api/colaboradores/c3', 'rh', body);
        assert.equal(refused.status, 409);
        assert.deepEqual(await refused.json(), {
          error: 'Colaborador desligado não pode ser alterado.',
          codigo: 'terminated-collaborator',
        });
      }

      assert.equal((await (await send('GET', '/api/colaboradores/c3', 'rh')).json()).podeEditar, false); // a tela esconde "Editar"
    },
    { writable: true },
  );
});

test('F39-TC-055 desligar: vira desligado; repetir é recusado; corrigir outros campos do desligado é recusado (P-61 substituída, QA da A1 d)', async () => {
  await withCollaboratorServer(
    async ({ send }) => {
      const done = await send('POST', '/api/colaboradores/c1/desligar', 'dp', { versao: 1 });
      assert.equal(done.status, 200);
      assert.equal((await done.json()).situacao, 'desligado');
      assert.equal((await send('POST', '/api/colaboradores/c1/desligar', 'dp', { versao: 2 })).status, 400);
      const fix = await send('PUT', '/api/colaboradores/c1', 'rh', { funcao: 'Função corrigida', situacao: 'desligado', versao: 2 });
      assert.equal(fix.status, 409);
      assert.equal((await fix.json()).error, 'Colaborador desligado não pode ser alterado.');
    },
    { writable: true },
  );
});

test('F39-TC-056 portão D10 que recusa (fora de dev/teste): 409 explicando a D10 e NADA é gravado', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const create = await send('POST', '/api/colaboradores', 'rh', NEW);
      assert.equal(create.status, 409);
      const body = await create.json();
      assert.equal(body.codigo, 'd10');
      assert.match(body.error, /dupla checagem e aprovação.*P-23.*Nada foi gravado/);
      assert.equal((await send('PUT', '/api/colaboradores/c1', 'rh', { funcao: 'Operador', versao: 1 })).status, 409);
      assert.equal((await send('POST', '/api/colaboradores/c1/desligar', 'dp', { versao: 1 })).status, 409);
      assert.equal((await (await get('/api/colaboradores', 'dp')).json()).total, 3);
      const c1 = await (await get('/api/colaboradores/c1', 'dp')).json();
      assert.deepEqual([c1.funcao, c1.situacao, c1.versao], ['Função', 'ativo', 1]);
    },
    { writable: true, gate: createApprovalRequiredGate() },
  );
});

test('F39-TC-057 sem as políticas (P-24/P-34) a escrita fica indisponível (503); a leitura continua', async () => {
  await withCollaboratorServer(async ({ get, send }) => {
    const response = await send('POST', '/api/colaboradores', 'rh', NEW);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).pergunta, 'P-24');
    assert.equal((await get('/api/colaboradores/c1', 'dp')).status, 200);
  });
});

test('F39-TC-058 o log registra a operação, nunca os valores enviados', async () => {
  await withCollaboratorServer(
    async ({ send, lines }) => {
      const marker = 'VALOR-QUE-NAO-VAI-PARA-O-LOG';
      assert.equal((await send('POST', '/api/colaboradores', 'rh', { ...NEW, funcao: marker })).status, 201);
      const log = lines.join('\n');
      assert.ok(log.includes('Cadastro de colaborador alterado.'));
      assert.ok(!log.includes(marker));
      assert.ok(!log.includes('N-0100'));
      assert.ok(!log.includes(fictitiousCpf(100)) && !log.includes(NEW.cpf) && !log.includes(NEW.nome));
    },
    { writable: true },
  );
});

test('F39-TC-059 formulário vazio: TODOS os erros de uma vez, com mensagens simples pelo rótulo do campo', async () => {
  await withCollaboratorServer(
    async ({ send }) => {
      const empty = await send('POST', '/api/colaboradores', 'rh', {
        cpf: '',
        empresa: '',
        nome: '',
        centroCusto: '',
        departamento: '',
        turno: '',
        matricula: '',
        admissao: '',
        funcao: '',
        vinculo: '',
        unidade: '',
        situacao: 'ativo',
      });
      assert.equal(empty.status, 400);
      const body = await empty.json();
      assert.deepEqual(body.erros, [
        { campo: 'cpf', mensagem: 'Informe o CPF.' },
        { campo: 'empresa', mensagem: 'Informe o código da empresa.' },
        { campo: 'nome', mensagem: 'Informe o nome.' },
        { campo: 'matricula', mensagem: 'Informe a matrícula.' },
        { campo: 'admissao', mensagem: 'Informe a data de admissão.' },
        { campo: 'funcao', mensagem: 'Informe a função.' },
        { campo: 'centroCusto', mensagem: 'Informe o centro de custo.' },
        { campo: 'departamento', mensagem: 'Informe o departamento.' },
        { campo: 'turno', mensagem: 'Informe o turno.' },
      ]); // unidade é opcional pela POLÍTICA DE TESTE (P-34)
      assert.equal(body.campo, 'cpf');

      const date = await send('POST', '/api/colaboradores', 'rh', { ...NEW, admissao: '31/02/2025', funcao: 'x'.repeat(201) });
      assert.deepEqual((await date.json()).erros, [
        { campo: 'admissao', mensagem: 'A data de admissão não é válida (use dd/mm/aaaa).' },
        { campo: 'funcao', mensagem: 'A função pode ter no máximo 200 caracteres.' },
      ]);

      // Mesma chave só com maiúsculas diferentes no código da empresa (regra do banco).
      const duplicate = await send('POST', '/api/colaboradores', 'rh', { ...NEW, cpf: fictitiousCpf(1), empresa: 'fic-01' });
      assert.equal(duplicate.status, 409);
      assert.deepEqual((await duplicate.json()).erros, [
        { campo: 'cpf', mensagem: 'Já existe um colaborador com este CPF nesta empresa.' },
      ]);
    },
    { writable: true },
  );
});

test('F39-TC-05A sem permissão recebe 403 ANTES de qualquer validação do corpo (nunca 400/415/503)', async () => {
  for (const writable of [true, false]) {
    await withCollaboratorServer(
      async ({ send }) => {
        // 1.1-A1 (T-11, Q-T1): cadastrar/alterar é do RH (o DP não); desligar é do DP (o RH não).
        for (const key of ['dp', 'admin', 'gestor', 'diretoria']) {
          assert.equal((await send('POST', '/api/colaboradores', key, {})).status, 403, `${key} POST vazio`);
          assert.equal((await send('PUT', '/api/colaboradores/c1', key, {})).status, 403, `${key} PUT vazio`);
          assert.equal(
            (await send('PUT', '/api/colaboradores/c1', key, 'x', { 'content-type': 'text/plain' })).status,
            403,
            `${key} não JSON`,
          );
          assert.equal((await send('PUT', '/api/colaboradores/nao-existe', key, {})).status, 403, `${key} id inexistente`);
        }
        for (const key of ['rh', 'admin', 'gestor', 'diretoria']) {
          assert.equal((await send('POST', '/api/colaboradores/c1/desligar', key, {})).status, 403, `${key} desligar sem versão`);
        }

        // Quem tem a permissão recebe a validação normal; sem as políticas, a indisponibilidade (503).
        assert.equal((await send('POST', '/api/colaboradores/c1/desligar', 'dp', {})).status, writable ? 400 : 503);
        assert.equal((await send('PUT', '/api/colaboradores/c1', 'rh', {})).status, writable ? 400 : 503);
      },
      { writable },
    );
  }
});

test('C-TC-021 QA da C: opções do centro de custo no formulário = os ativos da cópia, com a descrição; o servidor recusa fora da cópia', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const { centrosDeCusto } = await (await get('/api/colaboradores/centros-de-custo', 'dp')).json();
      assert.ok(centrosDeCusto.some((option) => option.codigo === 'FIC.01.001' && option.descricao.includes('Administração (fictícia)')));
      assert.ok(!centrosDeCusto.some((option) => option.codigo === 'FIC.09.999')); // inativo na cópia
      assert.equal((await get('/api/colaboradores/centros-de-custo', 'gestor')).status, 403);
      const changed = await send('PUT', '/api/colaboradores/c1', 'rh', { centroCusto: 'Texto livre', versao: 1 });
      assert.deepEqual([changed.status, (await changed.json()).campo], [400, 'centroCusto']);
    },
    { writable: true },
  );
});

test('F2-TC-002 1.1-F2 (AA-15): Prestadora opcional, só para PJ e Terceiro (sem diferenciar maiúsculas e acentos); alteração no histórico', async () => {
  await withCollaboratorServer(
    async ({ send, get }) => {
      const create = (index, fields) =>
        send('POST', '/api/colaboradores', 'rh', {
          ...payrollApiFields(200 + index, { cpf: formatCpf(fictitiousCpf(200 + index)), nome: `Pessoa Fictícia F2 ${index}` }),
          matricula: `F2-${index}`,
          admissao: '2025-02-03',
          funcao: 'Conferente',
          unidade: 'Unidade Norte',
          situacao: 'ativo',
          ...fields,
        });
      const third = await create(1, { vinculo: 'Terceiro', prestadora: '  Prestadora   Fictícia  ' });
      assert.equal(third.status, 201);
      const created = await third.json();
      assert.equal(created.prestadora, 'Prestadora Fictícia');
      assert.equal((await create(2, { vinculo: 'pj', prestadora: 'Outra Fictícia' })).status, 201); // grafia diferente
      assert.equal((await create(3, { vinculo: 'Terceiro' })).status, 201); // opcional
      for (const [index, vinculo] of [
        [4, 'CLT'],
        [5, 'Estágio'],
      ]) {
        const refused = await create(index, { vinculo, prestadora: 'Prestadora Fictícia' });
        const body = await refused.json();
        assert.deepEqual([refused.status, body.campo, body.error], [400, 'prestadora', 'Prestadora só para PJ e Terceiro.'], vinculo);
      }

      const tooLong = await create(6, { vinculo: 'PJ', prestadora: 'x'.repeat(201) });
      assert.deepEqual([tooLong.status, (await tooLong.json()).error], [400, 'A prestadora pode ter no máximo 200 caracteres.']);
      // trocar para CLT mantendo a prestadora: recusado; tirar a prestadora junto: aceito
      const toClt = await send('PUT', `/api/colaboradores/${created.id}`, 'rh', { vinculo: 'CLT', versao: created.versao });
      const refusedBody = await toClt.json();
      assert.deepEqual([toClt.status, refusedBody.campo, refusedBody.error], [400, 'prestadora', 'Prestadora só para PJ e Terceiro.']);
      // revisão: trocar para CLT tirando a prestadora junto é aceito (num colaborador à parte, para seguir com este)
      const other = await (await create(7, { vinculo: 'Terceiro', prestadora: 'Fictícia 7' })).json();
      const cleared = await send('PUT', `/api/colaboradores/${other.id}`, 'rh', { vinculo: 'CLT', prestadora: '', versao: other.versao });
      assert.equal(cleared.status, 200, await cleared.clone().text());
      assert.deepEqual([(await cleared.json()).prestadora, other.prestadora], [null, 'Fictícia 7']);
      const changed = await send('PUT', `/api/colaboradores/${created.id}`, 'rh', { prestadora: 'Nova Fictícia', versao: created.versao });
      assert.equal(changed.status, 200, await changed.clone().text());
      const history = await (await get(`/api/colaboradores/${created.id}/historico`, 'rh')).json();
      assert.deepEqual(history.itens[0].mudancas, [{ campo: 'Prestadora', antes: 'Prestadora Fictícia', depois: 'Nova Fictícia' }]);
    },
    { writable: true },
  );
});

test('RH-AJ-TC-001 1.1-ajustes-rh (Ivonilda, 10/11): opções da edição = as funções e os turnos que já estão no cadastro, sem repetir, em ordem', async () => {
  await withCollaboratorServer(
    async ({ get }) => {
      const response = await get('/api/colaboradores/funcoes-e-turnos', 'rh');
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { funcoes: ['Função', 'Operador'], turnos: ['1º turno', '3º turno'] });
      assert.equal((await get('/api/colaboradores/funcoes-e-turnos', 'gestor')).status, 403);
    },
    { writable: true },
  );
});

test('RH-AJ-TC-002 na edição, função e turno fora do cadastro são recusados no servidor; o que já existe (sem diferenciar maiúsculas) e o valor atual valem', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const refused = await send('PUT', '/api/colaboradores/c1', 'rh', { funcao: 'Função inventada', turno: 'Turno inventado', versao: 1 });
      assert.equal(refused.status, 400);
      const body = await refused.json();
      assert.equal(body.campo, 'funcao');
      assert.deepEqual(
        body.erros.map((error) => error.campo),
        ['funcao', 'turno'],
      );
      assert.equal((await (await get('/api/colaboradores/c1', 'rh')).json()).versao, 1); // nada gravado

      const changed = await send('PUT', '/api/colaboradores/c1', 'rh', { funcao: 'OPERADOR', turno: '3º TURNO', versao: 1 });
      assert.equal(changed.status, 200);
      assert.deepEqual((({ funcao, turno, versao }) => ({ funcao, turno, versao }))(await changed.json()), {
        funcao: 'Operador', // grava como está no cadastro
        turno: '3º turno',
        versao: 2,
      });
      // o valor atual continua valendo (outro campo muda; função e turno ficam)
      assert.equal((await send('PUT', '/api/colaboradores/c1', 'rh', { departamento: 'Expedição', versao: 2 })).status, 200);
    },
    { writable: true },
  );
});

test('RH-AJ-TC-003 o cadastro novo continua aceitando função e turno novos (a lista fechada é só da edição)', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const created = await send('POST', '/api/colaboradores', 'rh', { ...NEW, funcao: 'Função nova', turno: 'Turno novo' });
      assert.equal(created.status, 201);
      const { funcoes, turnos } = await (await get('/api/colaboradores/funcoes-e-turnos', 'rh')).json();
      assert.ok(funcoes.includes('Função nova') && turnos.includes('Turno novo'));
    },
    { writable: true },
  );
});

test('DSP-TC-003 POST /dispensa-ponto (Bruno, 11/12): só RH e DP (403 para os demais, antes de ler o corpo); campo desconhecido 400; o detalhe mostra "dispensadoPonto"', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      for (const key of ['admin', 'gestor', 'diretoria']) {
        assert.equal((await send('POST', '/api/colaboradores/c1/dispensa-ponto', key, { dispensado: true, versao: 1 })).status, 403, key);
      }
      assert.equal((await send('POST', '/api/colaboradores/c1/dispensa-ponto', null, { dispensado: true, versao: 1 })).status, 401);
      const unknown = await send('POST', '/api/colaboradores/c1/dispensa-ponto', 'rh', { dispensado: true, motivo: 'x', versao: 1 });
      assert.equal(unknown.status, 400);
      assert.equal((await send('POST', '/api/colaboradores/c1/dispensa-ponto', 'rh', { dispensado: 'sim', versao: 1 })).status, 400);

      const marked = await send('POST', '/api/colaboradores/c1/dispensa-ponto', 'rh', { dispensado: true, versao: 1 });
      assert.equal(marked.status, 200);
      assert.deepEqual((({ dispensadoPonto, versao, semMudanca }) => ({ dispensadoPonto, versao, semMudanca }))(await marked.json()), {
        dispensadoPonto: true,
        versao: 2,
        semMudanca: false,
      });
      const detail = await (await get('/api/colaboradores/c1', 'dp')).json();
      assert.deepEqual([detail.dispensadoPonto, detail.podeEditarDispensaPonto], [true, true]);
      assert.equal((await (await get('/api/colaboradores/c1', 'admin')).json()).podeEditarDispensaPonto, false);
      const back = await send('POST', '/api/colaboradores/c1/dispensa-ponto', 'dp', { dispensado: false, versao: 2 });
      assert.equal((await back.json()).dispensadoPonto, false);
    },
    { writable: true },
  );
});
