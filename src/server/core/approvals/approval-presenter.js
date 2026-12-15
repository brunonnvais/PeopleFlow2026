// b1 — Apresentação de um pedido de aprovação: o que muda (de → para), nos rótulos e formatos da tela de cada módulo.
// O pedido guarda o dado canônico (ex.: CPF com os 11 dígitos); aqui ele é mostrado conforme quem vê (CPF mascarado sem
// "CPF do colaborador × ver", P-83). Nunca mostra id técnico.
import { MODULES, ACTIONS } from '../access/catalog.js';
import { presentHistoryEntry } from '../collaborators/collaborator-history.js';
import { formatDateTime } from '../audit/entity-history.js';
import { STATUS_LABELS } from './approval-service.js';
import { LEGAL_BASES } from '../lgpd/lgpd-catalog.js';
import { HR_REGISTER_MODULES } from '../hr-registers/hr-register-definitions.js';
import { presentHrChanges } from '../hr-registers/hr-register-history.js';
import { JOB_TITLE_MODULE, presentJobTitleChanges } from '../job-titles/job-title-definitions.js';
import { SALARY_MASKED_NOTICE, SCRAMBLED_NOTICE } from '../lgpd/scrambler.js';
import { MATRIX_PROCESSES, systemDefaultLabel } from './approval-matrix-service.js';
import { describeCompany } from '../companies/inscriptions.js';

export const OPERATION_LABELS = Object.freeze({
  create: 'Cadastro',
  update: 'Alteração',
  terminate: 'Desligamento',
  grant: 'Permissão concedida',
  revoke: 'Permissão retirada',
  'add-member': 'Inclusão no grupo',
  'remove-member': 'Retirada do grupo',
  import: 'Carga inicial', // b4
});

const EMPTY = '—';

/** Nome da operação para a tela (QA da parte 4, M1: na matriz, "Cadastro" confundia). */
export function operationLabelOf(request) {
  if (request.module === 'approval-matrix') {
    if (request.replay?.action === 'remove') return 'Voltar ao padrão';
    return request.operation === 'create' ? 'Nova linha da matriz' : 'Troca da sequência';
  }

  return OPERATION_LABELS[request.operation] ?? 'Alteração';
}
const permissionLabel = (key) => {
  const [module, action] = key.split('|');
  return `${MODULES[module]?.label ?? module} · ${(ACTIONS[action] ?? action).toLocaleLowerCase('pt-BR')}`;
};
const yesNo = (value) => (value === true ? 'Ativo' : value === false ? 'Inativo' : EMPTY);
const text = (value) => (value === null || value === undefined || value === '' ? EMPTY : String(value));

/** Mudanças "campo: de → para" de um pedido, conforme o módulo. */
export function presentChanges(request, viewer = {}) {
  const before = request.before ?? null;
  const after = request.after ?? null;
  if (request.module === 'collaborators') {
    // Mesma apresentação do histórico do colaborador (F37): só o que muda; no cadastro, os valores iniciais.
    const entry = { operation: request.operation, before, after: after ?? {}, occurredAt: request.requestedAt, context: {} };
    return presentHistoryEntry(entry, '', viewer).mudancas;
  }

  if (request.module === 'access-profiles') {
    if (before?.permissions || after?.permissions) {
      const had = new Set(before?.permissions ?? []);
      const has = new Set(after?.permissions ?? []);
      return [...new Set([...had, ...has])]
        .filter((key) => had.has(key) !== has.has(key))
        .sort()
        .map((key) => ({ campo: permissionLabel(key), antes: had.has(key) ? 'Sim' : 'Não', depois: has.has(key) ? 'Sim' : 'Não' }));
    }

    if (request.operation === 'add-member' || request.operation === 'remove-member') {
      return [{ campo: 'Pessoa', antes: text(before?.login), depois: text(after?.login) }];
    }

    const fields = [
      ['code', 'Código', text],
      ['name', 'Nome', text],
      ['active', 'Situação', yesNo],
    ];
    return fields
      .filter(([field]) => before === null || before[field] !== after?.[field])
      .map(([field, label, format]) => ({
        campo: label,
        antes: before === null ? null : format(before[field]),
        depois: format(after?.[field]),
      }));
  }

  if (request.module === 'cost-center-managers') {
    return [
      { campo: 'Centro de custo', antes: text(before?.costCenter), depois: text(after?.costCenter ?? before?.costCenter) },
      { campo: 'Gestor', antes: text(before?.manager), depois: text(after?.manager) },
    ].filter((change) => change.antes !== change.depois || change.campo === 'Gestor');
  }

  // 1.2.10 (Bruno, 07/12): a pessoa gestora (ficha ou nome provisório) — a planilha mostra o arquivo, as contagens e cada
  // centro de custo; o pedido de um centro só mostra o gestor de antes e o novo (e se é provisório). Sem CPF nem matrícula.
  if (request.module === 'cost-center-manager-people' && request.operation === 'import') {
    return [
      { campo: 'Arquivo', antes: null, depois: text(after?.fileName) },
      { campo: 'Centros de custo novos', antes: null, depois: text(after?.novas) },
      { campo: 'Centros de custo alterados', antes: null, depois: text(after?.alteradas) },
      { campo: 'Linhas iguais (nada muda)', antes: null, depois: text(after?.iguais) },
      { campo: 'Gestores por ficha', antes: null, depois: text(after?.ficha) },
      { campo: 'Gestores provisórios (falta cadastro)', antes: null, depois: text(after?.provisorio) },
      ...(after?.items ?? []).map((item) => ({
        campo: `Centro de custo ${item.name}`,
        antes: item.before ?? null,
        depois: text(item.after),
      })),
    ];
  }

  if (request.module === 'cost-center-manager-people') {
    const show = (snapshot) =>
      snapshot ? `${snapshot.manager}${snapshot.kind === 'provisorio' ? ' (provisório: falta cadastro)' : ' (ficha)'}` : null;
    return [
      { campo: 'Centro de custo', antes: null, depois: text(after?.costCenter ?? before?.costCenter) },
      { campo: 'Gestor', antes: show(before), depois: show(after) ?? 'sem gestor' },
    ];
  }

  if (request.module === 'users') {
    // b5: e-mail, grupos, situação e colaborador (nome e matrícula; nunca o CPF nem a senha).
    const fields = [
      ['login', 'E-mail', text],
      ['groups', 'Grupos', (value) => (Array.isArray(value) && value.length > 0 ? value.join(', ') : EMPTY)],
      ['active', 'Situação', yesNo],
      ['collaborator', 'Colaborador vinculado', text],
    ];
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    return fields
      .filter(([field]) => before === null || !same(before[field], after?.[field]))
      .map(([field, label, format]) => ({
        campo: label,
        antes: before === null ? null : format(before[field]),
        depois: format(after?.[field]),
      }));
  }

  if (request.module === 'imports') {
    // b4: a carga inteira (6.8 C6) — arquivo, linhas, novos e o tamanho da amostra; nunca os dados das linhas.
    return [
      { campo: 'Arquivo', antes: null, depois: text(after?.fileName) },
      { campo: 'Origem do arquivo', antes: null, depois: text(after?.origin) },
      { campo: 'Linhas do arquivo', antes: null, depois: text(after?.lines) },
      { campo: 'Colaboradores novos', antes: null, depois: text(after?.toCreate) },
      // 1.1-S1 (P-139): colaboradores já cadastrados sem salário que a carga preenche.
      ...((after?.toFillSalary ?? (after?.toFillCostCenter ? 0 : after?.toFill))
        ? [{ campo: 'Salário preenchido pela carga (já cadastrados)', antes: null, depois: text(after.toFillSalary ?? after.toFill) }]
        : []),
      // 1.1-carga-cc: já cadastrados sem centro de custo que a carga preenche pelo DE → PARA aprovado
      ...(after?.toFillCostCenter
        ? [{ campo: 'Centro de custo preenchido pelo DE → PARA (já cadastrados)', antes: null, depois: text(after.toFillCostCenter) }]
        : []),
      // N-1: com salário, só quem vê salário aprova.
      ...(after?.withSalary ? [{ campo: 'Salário', antes: null, depois: 'Com salário: aprova quem tem "Salário × ver"' }] : []),
      { campo: 'Amostra para conferir (20% por empresa)', antes: null, depois: text(after?.sample) },
      // 1.1-A5 (P-112): carga com dado real fora de produção.
      ...(after?.scrambled ? [{ campo: 'Embaralhamento', antes: null, depois: SCRAMBLED_NOTICE }] : []),
      // AA-17: na homologação, só o salário é mascarado.
      ...(after?.salaryMasked ? [{ campo: 'Salário mascarado', antes: null, depois: SALARY_MASKED_NOTICE }] : []),
    ];
  }

  if (request.module === 'companies') {
    // b8: empresa do grupo. 1.1-A14: empregador (raiz do CNPJ ou CPF MASCARADO) e estabelecimento, como na lista.
    // Revisão: o que mudou é decidido pelos valores reais (dois CPFs diferentes podem ter a mesma máscara); a tela só mostra
    // o texto mascarado, com "(alterado)" quando a máscara esconde a mudança.
    const view = (company) => (company ? { code: company.code, name: company.name, ...describeCompany(company) } : null);
    const raw = (company) =>
      company
        ? {
            code: company.code,
            name: company.name,
            employer: `${company.cnpjRoot ?? ''}|${company.employerCpf ?? ''}`,
            establishment: `${company.establishmentType ?? ''}|${company.establishment ?? ''}`,
          }
        : null;
    const [was, will] = [view(before), view(after)];
    const [rawWas, rawWill] = [raw(before), raw(after)];
    const fields = [
      ['code', 'Código da empresa'],
      ['name', 'Nome'],
      ['employer', 'Empregador'],
      ['establishment', 'Estabelecimento'],
    ];
    return fields
      .filter(([field]) => rawWas === null || rawWas[field] !== rawWill?.[field])
      .map(([field, label]) => {
        const hidden = was !== null && was[field] === will?.[field]; // mudou, mas a máscara é igual
        return {
          campo: label,
          antes: was === null ? null : text(was[field]),
          depois: hidden ? `${text(will?.[field])} (alterado)` : text(will?.[field]),
        };
      });
  }

  if (request.module === 'lgpd') {
    // b7: base legal (rótulos do art. 7º), retenção do tratamento ou retenção das linhas das prévias e cargas.
    const bases = (codes) =>
      Array.isArray(codes) && codes.length > 0
        ? codes.map((code) => LEGAL_BASES.find((base) => base.code === code)?.label ?? code).join('; ')
        : EMPTY;
    const fields = [
      ['treatment', 'Tratamento', text],
      ['legalBases', 'Base legal', bases],
      ['retention', 'Retenção', text],
      ['importRetentionDays', 'Retenção das linhas das prévias e cargas (dias)', text],
    ];
    return fields
      .filter(([field]) => (after && field in after) || (before && field in before))
      .map(([field, label, format]) => ({
        campo: label,
        antes: before === null ? null : format(before?.[field]),
        depois: format(after?.[field]),
      }));
  }

  // 1.1-A10 (DP-3): planilha do DE → PARA — o arquivo, as contagens e cada Departamento (centro de custo de antes → novo).
  if (request.module === 'cost-center-mapping' && request.operation === 'import') {
    return [
      { campo: 'Arquivo', antes: null, depois: text(after?.fileName) },
      { campo: 'Correspondências novas', antes: null, depois: text(after?.novas) },
      { campo: 'Correspondências alteradas', antes: null, depois: text(after?.alteradas) },
      { campo: 'Linhas iguais (nada muda)', antes: null, depois: text(after?.iguais) },
      ...(after?.items ?? []).map((item) => ({ campo: `Departamento ${item.name}`, antes: item.before ?? null, depois: text(item.after) })),
    ];
  }

  // 1.1-B: cadastros do RH (retratos já legíveis: nomes, datas, abrangência).
  if (HR_REGISTER_MODULES.includes(request.module)) return presentHrChanges(before, after);
  // 1.1-F8: o salário praticado só para quem tem "Salário × ver"; os demais leem "valor restrito".
  // 1.1-A13: tabela de funções do Alterdata — arquivo, contagens e cada código (cargo de antes → novo: nome · nível · CBO).
  if (request.module === JOB_TITLE_MODULE && request.operation === 'import') {
    return [
      { campo: 'Arquivo', antes: null, depois: text(after?.fileName) },
      { campo: 'Cargos novos', antes: null, depois: text(after?.novas) },
      { campo: 'Cargos alterados', antes: null, depois: text(after?.alteradas) },
      { campo: 'Iguais (nada muda)', antes: null, depois: text(after?.iguais) },
      { campo: 'Linhas repetidas idênticas (contadas uma vez)', antes: null, depois: text(after?.repetidas) },
      { campo: 'Níveis revisados pelo RH', antes: null, depois: text(after?.revisados) },
      ...(after?.items ?? []).map((item) => ({
        campo: `Código ${item.code}${item.reviewed ? ' (nível revisado)' : ''}`,
        antes: item.before ?? null,
        depois: text(item.after),
      })),
    ];
  }

  if (request.module === JOB_TITLE_MODULE) {
    return presentJobTitleChanges(before, after, { canSeeSalary: viewer.canSeeSalary === true, salaryValue: viewer.salaryValue ?? null });
  }

  // Onda 2 / B3 (04; 9.1): pedido de ausência — já em texto de tela; o anexo só como tipo e tamanho (o conteúdo nunca vem).
  if (request.module === 'absences') {
    return [
      ['colaborador', 'Colaborador'],
      ['centroCusto', 'Centro de custo'],
      ['tipo', 'Tipo de ausência'],
      ['periodo', 'Período'],
      ['dias', 'Dias contados'],
      ['feriados', 'Feriados e dias emendados no período'],
      ['saldo', 'Saldo de férias'],
      ['anexo', 'Anexo'],
    ].map(([field, label]) => ({ campo: label, antes: null, depois: text(after?.[field]) }));
  }

  // Onda 2 / B5 (05): justificativa de uma ocorrência do ponto (já em texto de tela; o motivo vem do cadastro do RH).
  if (request.module === 'time-records') {
    return [
      ['colaborador', 'Colaborador'],
      ['centroCusto', 'Centro de custo'],
      ['dia', 'Dia'],
      ['ocorrencia', 'Ocorrência'],
      ['marcacoes', 'Marcações do dia'],
      ['motivo', 'Motivo'],
    ].map(([field, label]) => ({ campo: label, antes: null, depois: text(after?.[field]) }));
  }

  // NSI-12: justificativa do gestor direto para a diferença entre presença (P2P) e ponto (já em texto de tela).
  if (request.module === 'presence-check-team') {
    return [
      ['colaborador', 'Colaborador'],
      ['centroCusto', 'Centro de custo'],
      ['dia', 'Dia'],
      ['situacao', 'Situação (presença × ponto)'],
      ['passagens', 'Passagens nas barreiras'],
      ['marcacoes', 'Marcações do dia'],
      ['motivo', 'Motivo'],
    ].map(([field, label]) => ({ campo: label, antes: null, depois: text(after?.[field]) }));
  }

  // Onda 2 / B5 (05): arquivo de ponto (AFD/AEJ) — só totais (nunca CPF nem horários).
  if (request.module === 'time-punches') {
    return [
      ['kind', 'Arquivo'],
      ['company', 'Empresa'],
      ['punches', 'Marcações no arquivo'],
      ['new', 'Marcações novas'],
      ['alreadyImported', 'Já importadas (nada muda)'],
      ['linked', 'Ligadas a um colaborador'],
      ['notFound', 'Sem colaborador na empresa (CPF não encontrado)'],
      ['people', 'Pessoas no arquivo'],
      // P-150: só no AEJ — dias com horário contratual (04) e faltas apontadas (07, código 2)
      ['scheduleDays', 'Dias com horário (AEJ)', true],
      ['missedDays', 'Faltas apontadas no AEJ', true],
      ['bondsWithoutPunches', 'Vínculos sem marcação no período (não é falta)', true],
      ['repFromAfd', 'Marcações que já vieram por AFD', true],
      // AFD depois do AEJ (11/12): a marcação já veio pelo AEJ; o AFD só completa o REP
      ['fromAej', 'Marcações que já vieram pelo AEJ', true],
      ['repCompleted', 'REP completado nas marcações do AEJ', true],
    ]
      .filter(([field, , aejOnly]) => !aejOnly || after?.[field] !== undefined)
      .map(([field, label]) => ({ campo: label, antes: null, depois: text(after?.[field]) }));
  }

  // Onda 2 / B4 (04): carga dos saldos de férias — o arquivo, as contagens e cada colaborador (saldo de antes → novo).
  if (request.module === 'vacation-balances') {
    return [
      { campo: 'Arquivo', antes: null, depois: text(after?.arquivo) },
      { campo: 'Saldos novos', antes: null, depois: text(after?.novas) },
      { campo: 'Saldos alterados', antes: null, depois: text(after?.alteradas) },
      { campo: 'Linhas iguais (nada muda)', antes: null, depois: text(after?.iguais) },
      ...(after?.itens ?? []).map((item) => ({ campo: text(item.colaborador), antes: item.antes ?? null, depois: text(item.depois) })),
    ];
  }

  // 1.1-C4.2 (45): campanha da emenda (os valores já vêm em texto de tela) e o formulário do gestor (totais e cada pessoa).
  if (request.module === 'holiday-bridge') {
    return [
      ['holiday', 'Feriado'],
      ['bridgeDate', 'Data a emendar'],
      ['effectType', 'Tipo de efeito'],
      ['scope', 'Escopo'],
      ['deadline', 'Prazo de resposta dos gestores'],
    ].map(([field, label]) => ({ campo: label, antes: null, depois: text(after?.[field]) }));
  }

  if (request.module === 'holiday-bridge-forms') {
    const totals = after?.totals ?? {};
    return [
      { campo: 'Formulário de', antes: null, depois: text(after?.owner) },
      { campo: 'Data a emendar', antes: null, depois: text(after?.bridgeDate) },
      { campo: 'Tipo de efeito', antes: null, depois: text(after?.effectType) },
      { campo: 'Total de colaboradores', antes: null, depois: text(totals.total) },
      { campo: 'Trabalharão', antes: null, depois: text(totals.working) },
      { campo: 'Emendarão', antes: null, depois: text(totals.bridging) },
      ...(after?.rows ?? []).map((row) => ({
        campo: `${row.jobFunction ? `${row.name} (${row.jobFunction})` : row.name}${row.onLeave ? ' — Afastado' : ''}${row.costCenterMark ? ` — ${row.costCenterMark}` : ''}`,
        antes: null,
        depois: row.bridge ? 'Emenda' : 'Trabalha',
      })),
    ];
  }

  // 1.1-C4 parte 4 (QA M1): mudança na matriz — processo, escopo e a sequência de antes (o que vale hoje) e de depois
  if (request.module === 'approval-matrix') {
    // pedido criado antes do QA (M1) não tem o "antes" de uma linha nova: na linha de "todos" é sempre o padrão do sistema; numa
    // linha de escopo, era o padrão do sistema ou a linha de "todos" que existisse na época
    const process = Object.keys(MATRIX_PROCESSES).find((key) => MATRIX_PROCESSES[key].label === after?.process);
    const general = /^Todos /.test(after?.scope ?? '');
    const formerly =
      before === null && process
        ? general
          ? systemDefaultLabel(process)
          : `${systemDefaultLabel(process)}, ou a linha de "todos" que valia na época`
        : before?.sequence;
    return [
      { campo: 'Processo', antes: null, depois: text(after?.process ?? before?.process) },
      { campo: 'Escopo', antes: null, depois: text(after?.scope ?? before?.scope) },
      { campo: 'Sequência de aprovação', antes: text(formerly), depois: text(after?.sequence) },
    ];
  }

  // 1.1-C4 parte 3 (47): procuração de gestor (retratos já legíveis: logins e datas)
  if (request.module === 'manager-delegations') {
    // QA (F4): encerrar antes (ou cancelar) muda só o fim e a situação — gestor e procurador já estão no nome do pedido
    const fields =
      before === null
        ? [
            ['manager', 'Gestor'],
            ['delegate', 'Procurador'],
            ['start', 'Início'],
            ['end', 'Fim'],
            ['status', 'Situação'],
          ]
        : [
            ['end', 'Fim'],
            ['status', 'Situação'],
          ];
    return fields.map(([field, label]) => ({
      campo: label,
      antes: before === null ? null : text(before[field]),
      depois: text(after?.[field]),
    }));
  }

  // Organograma provisório (Tadeu, 26/11): o resumo da versão (sem os responsáveis) ou a troca de fonte.
  if (request.module === 'org-chart-provisional') {
    const list = (value) => (Array.isArray(value) && value.length > 0 ? value.join(', ') : EMPTY);
    const fields = [
      ['source', 'Fonte do organograma', text],
      ['areas', 'Áreas', text],
      ['levels', 'Níveis', text],
      ['support', 'Áreas de apoio (tracejadas)', text],
      ['top', 'Topo', text],
      ['secondLevel', 'Áreas logo abaixo do topo', list],
      ['branches', 'Empresas / ramos', list],
    ];
    const same = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
    return fields
      .filter(([field]) => (after && field in after) || (before && field in before))
      .filter(([field]) => request.replay?.action === 'load' || !same(before?.[field], after?.[field]))
      .map(([field, label, format]) => ({
        campo: label,
        antes: before === null ? null : format(before[field]),
        depois: format(after?.[field]),
      }));
  }

  if (request.module === 'parameters') {
    const changes = [];
    if ((before?.value ?? null) !== (after?.value ?? null))
      changes.push({ campo: 'Valor', antes: text(before?.value), depois: text(after?.value) });
    if (before?.active !== after?.active) changes.push({ campo: 'Situação', antes: yesNo(before?.active), depois: yesNo(after?.active) });
    return changes;
  }

  return [];
}

/** 1.1-C4.1: situação de cada etapa (chave para a cor e texto da tela; a cor nunca vem sozinha). */
const STEP_STATES = Object.freeze({
  aprovada: 'Aprovada',
  reprovada: 'Reprovada',
  devolvida: 'Devolvida para revisão',
  vista: 'Vista',
  pendente: 'Pendente',
  aguardando: 'Aguardando a etapa anterior',
  'nao-decidida': 'Não decidida',
});

function stepState(request, step, position, current) {
  if (step.decision === 'approved') return 'aprovada';
  if (step.decision === 'rejected') return 'reprovada';
  if (step.decision === 'returned') return 'devolvida';
  if (request.status !== 'pending') return 'nao-decidida';
  if (position === current) return step.seenAt ? 'vista' : 'pendente';
  return 'aguardando';
}

/** 1.1-C4 parte 3: a etapa decidida pelo procurador (ou pela área, por causa da procuração) mostra o rótulo de então. */
const stepLabel = (step) => step.decidedAs?.label ?? step.label;

/** Etapas no contrato da API: quem aprova, a situação e a decisão (1.1-C4.1: em sequência; "vista" com quem e quando). */
export const presentSteps = (request, current = request.steps.findIndex((step) => step.decision === null)) =>
  request.steps.map((step, position) => {
    const state = stepState(request, step, position, current);
    return {
      aprovador: stepLabel(step),
      situacao: state,
      decisao: STEP_STATES[state],
      por: step.decidedByLogin ?? null,
      quando: step.decidedAt ? formatDateTime(step.decidedAt) : null,
      vistaPor: step.decision === null ? (step.seenByLogin ?? null) : null,
      vistaEm: step.decision === null && step.seenAt ? formatDateTime(step.seenAt) : null,
    };
  });

/** 1.1-C4.1: perguntas e respostas do pedido (quem, para quem, quando); `answerable` = ids que esta pessoa pode responder. */
export const presentQuestions = (request, answerable = []) =>
  (request.questions ?? []).map((question) => ({
    id: question.id,
    de: question.askedByLogin ?? null,
    para: question.toLogin ?? null,
    pergunta: question.text,
    quando: formatDateTime(question.askedAt),
    resposta: question.answer,
    respondidaEm: question.answeredAt ? formatDateTime(question.answeredAt) : null,
    possoResponder: answerable.includes(question.id),
  }));

/** 1.1-C4.1: decisões do pedido em ordem (inclui a volta de etapa, que desfaz aprovações e não fica nas etapas). */
export const presentEvents = (request) =>
  (request.events ?? []).map((event) => {
    const step = (index) => (request.steps[index] ? stepLabel(request.steps[index]) : 'etapa');
    const what = {
      approve: `Aprovou (${step(event.step)})`,
      reject: `Reprovou e encerrou (${step(event.step)})`,
      return: `Devolveu para revisão (${step(event.step)})`,
      'back-to-step': `Reprovou e voltou para: ${step(event.toStep)}`,
      // 1.1-C4 parte 4: escalonamento automático (prazo vencido)
      escalate: `Escalonado por prazo vencido: de ${event.from} para ${event.to}`,
    }[event.type];
    return { oQue: what ?? event.type, por: event.byLogin ?? null, quando: formatDateTime(event.at), motivo: event.reason ?? null };
  });

/** Resumo das etapas numa linha (para a lista): "RH: pendente · Gestor do centro de custo X: aprovada". */
export const stepsSummary = (request) => {
  const current = request.steps.findIndex((step) => step.decision === null);
  return request.steps
    .map((step, position) => `${stepLabel(step)}: ${STEP_STATES[stepState(request, step, position, current)].toLowerCase()}`)
    .join(' · ');
};

export const statusLabel = (status) => STATUS_LABELS[status] ?? status;
