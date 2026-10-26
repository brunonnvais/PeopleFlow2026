// 1.1-C4.2 (45; 6.4) — API da emenda de feriados. Nenhuma regra aqui: permissão, validação, disparo e a fila ficam no núcleo.
// - GET  /api/emenda/opcoes                           feriados ativos (com a data a emendar sugerida), tipos de efeito, Locais e Atividades
// - GET  /api/emenda/campanhas                        campanhas e o andamento resumido
// - POST /api/emenda/campanhas { feriado, dataEmenda, tipoEfeito, local?, atividade?, prazo }   abre (vira pedido; outro RH aprova) → 202
// - GET  /api/emenda/campanhas/:id                    andamento por gestor e, com tudo aprovado, o resumo só com totais
// - GET  /api/emenda/campanhas/:id/resumo.csv         CSV do resumo (só totais; E-Q4)
// - GET  /api/emenda/formularios                      os formulários desta pessoa (a aba da Central)
// - GET  /api/emenda/formularios/:id                  um formulário (cabeçalho, lista e totais)
// - POST /api/emenda/formularios/:id/envio { respostas: { <colaborador>: true|false }, versao }   envia (RH → Diretoria) → 202
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { formatIsoDate, weekdayOf } from '../core/hr-registers/hr-register-definitions.js';
import { totalsOf } from '../core/holiday-bridge/holiday-bridge-service.js';
import { CSV_BOM, csvText } from '../core/grid/csv.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '200kb', strict: true, type: 'application/json' });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const STATE_LABELS = Object.freeze({
  'a-preencher': 'A preencher',
  'em-aprovacao': 'Em aprovação',
  devolvido: 'Devolvido ao gestor',
  aprovado: 'Aprovado',
});

class UnsupportedMediaError extends Error {}

const dateWithDay = (ymd) => `${formatIsoDate(ymd)} (${weekdayOf(ymd)})`;
const csvCell = (value) => (typeof value === 'number' ? String(value) : csvText(value)); // revisão: neutraliza fórmula
const pct = (value) => `${String(value).replace('.', ',')}%`;

/** Campanha no contrato da API (cabeçalho do passo 3). */
function campaignBody(campaign) {
  return {
    id: campaign.id,
    feriado: campaign.holiday.name,
    tipoFeriado: campaign.holiday.type,
    dataFeriado: dateWithDay(campaign.holiday.date),
    dataEmenda: dateWithDay(campaign.bridgeDate),
    tipoEfeito: { nome: campaign.effectType.name, descricao: campaign.effectType.description, ...effectBody(campaign.effectType) },
    local: campaign.scope.locationName ?? (campaign.scope.locationCode ? campaign.scope.locationCode : 'Todos'),
    atividade: campaign.scope.activityName ?? (campaign.scope.activityCode ? campaign.scope.activityCode : 'Todas'),
    prazo: formatIsoDate(campaign.deadline),
    abertaPor: campaign.openedByLogin ?? null,
  };
}

const effectBody = (effect) => ({
  geraFalta: effect.generatesAbsence,
  descontaBeneficios: effect.deductsBenefits,
  debitaFerias: effect.debitsVacation,
  exigeCompensacao: effect.requiresCompensation,
});

const totalsBody = (totals) => ({
  total: totals.total,
  trabalharao: totals.working,
  emendarao: totals.bridging,
  trabalharaoPercentual: totals.workingPercent,
  emendaraoPercentual: totals.bridgingPercent,
});

const progressBody = ({ state, stage, requestId, overdue }) => ({
  situacao: state,
  situacaoRotulo: STATE_LABELS[state],
  etapa: stage,
  aprovacao: requestId,
  prazoVencido: overdue,
});

/** @param {{ holidayBridgeService: object, logger?: object }} deps */
export function createHolidayBridgeRoutes({ holidayBridgeService, logger = { info() {} } }) {
  const service = holidayBridgeService;

  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: item.field ?? null,
        mensagem: item.message,
      }));
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code, erros });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'Os dados mudaram desde que você abriu. Recarregue a página.', codigo: 'conflito' });
    } else {
      throw error;
    }
  }

  async function readBody(request, response, allowed) {
    if (!request.is('application/json')) throw new UnsupportedMediaError();
    try {
      await new Promise((resolve, reject) => parseJsonBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch {
      throw new ValidationError('invalid-body', 'Requisição inválida.');
    }

    const body = request.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new ValidationError('invalid-body', 'Requisição inválida.');
    for (const key of Object.keys(body)) {
      if (!allowed.includes(key)) throw new ValidationError('unknown-field', 'Campo inválido.', { field: key });
    }

    return body;
  }

  async function options(_request, response, identity) {
    const result = await service.options(identity);
    sendJson(response, 200, {
      feriados: result.holidays.map((holiday) => ({
        id: holiday.id,
        nome: holiday.name,
        tipo: holiday.type,
        data: holiday.date,
        diaSemana: holiday.weekday,
        sugestao: holiday.suggested,
      })),
      tiposEfeito: result.effectTypes.map(({ id, name }) => ({ id, nome: name })),
      locais: result.locations.map((item) => ({ codigo: item.code, nome: item.name ?? item.code })),
      atividades: result.activities.map((item) => ({ codigo: item.code, nome: item.name ?? item.code })),
    });
  }

  async function listCampaigns(_request, response, identity) {
    const items = await service.listCampaigns(identity);
    sendJson(response, 200, {
      itens: items.map(({ campaign, forms, approved, done }) => ({
        ...campaignBody(campaign),
        formularios: forms,
        aprovados: approved,
        concluida: done,
      })),
    });
  }

  async function openCampaign(request, response, identity) {
    const body = await readBody(request, response, ['feriado', 'dataEmenda', 'tipoEfeito', 'local', 'atividade', 'prazo']);
    await service.open(
      identity,
      {
        holidayId: body.feriado,
        bridgeDate: body.dataEmenda,
        effectTypeId: body.tipoEfeito,
        locationCode: body.local || null,
        activityCode: body.atividade || null,
        deadline: body.prazo,
      },
      response.locals.correlationId,
    );
    sendJson(response, 200, { semMudanca: true });
  }

  async function campaignDetail(_request, response, identity, id) {
    const result = await service.getCampaign(identity, id);
    sendJson(response, 200, {
      ...campaignBody(result.campaign),
      concluida: result.done,
      podeExportar: result.canExport,
      foraDaCampanha: result.campaign.outsideScope ?? 0, // QA da C4.2: escopo restrito, sem centro de custo
      diasEmendados: result.bridgedDays,
      andamento: result.progress
        .map(({ form, totals, ...progress }) => ({
          formulario: form.id,
          gestor: form.ownerLogin ?? 'Sem gestor (RH preenche)',
          centrosCusto: form.costCenters,
          ...totalsBody(totals),
          ...progressBody(progress),
        }))
        .sort((a, b) => a.gestor.localeCompare(b.gestor, 'pt-BR')),
      resumo: result.summary
        ? {
            linhas: result.summary.lines.map((line) => ({ local: line.location, atividade: line.activity, ...totalsBody(line) })),
            grupo: totalsBody(result.summary.group),
          }
        : null,
    });
  }

  async function summaryCsv(_request, response, identity, id) {
    const { campaign, summary } = await service.summaryCsv(identity, id);
    const header = ['Local', 'Atividade', 'Total', 'Trabalharão', '% trabalharão', 'Emendarão', '% emendarão'];
    const row = (local, activity, line) =>
      [local, activity, line.total, line.working, pct(line.workingPercent), line.bridging, pct(line.bridgingPercent)]
        .map(csvCell)
        .join(';');
    const lines = [
      header.join(';'),
      ...summary.lines.map((line) => row(line.location, line.activity, line)),
      row('Grupo (total)', '', summary.group),
    ];
    const name = `emenda-${campaign.holiday.date}-resumo.csv`;
    logger.info('CSV do resumo da emenda exportado.', {
      userId: identity.userId,
      campaignId: id,
      correlationId: response.locals.correlationId,
    });
    response
      .status(200)
      .type('text/csv; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="${name}"`)
      .end(`${CSV_BOM}${lines.join('\r\n')}\r\n`);
  }

  const formSummary = ({ form, campaign, delegation = null, fill: _fill, ...progress }) => ({
    id: form.id,
    feriado: campaign.holiday.name,
    dataEmenda: dateWithDay(campaign.bridgeDate),
    prazo: formatIsoDate(campaign.deadline),
    gestor: form.ownerLogin ?? 'Sem gestor (RH preenche)',
    // 1.1-C4 parte 3: no período da procuração, quem preenche é o procurador
    procuracao: delegation ? { procurador: delegation.delegateLogin, ate: formatIsoDate(delegation.endDate) } : null,
    pessoas: form.rows.length,
    ...progressBody(progress),
  });

  async function myForms(_request, response, identity) {
    const items = await service.myForms(identity);
    const order = { devolvido: 0, 'a-preencher': 1, 'em-aprovacao': 2, aprovado: 3 };
    const itens = items
      .map((item) => ({ ...formSummary(item), possoPreencher: item.fill }))
      .sort((a, b) => order[a.situacao] - order[b.situacao]);
    sendJson(response, 200, {
      itens,
      // o gestor com procuração vê os dele, mas quem preenche é o procurador (não conta para ele)
      paraPreencher: itens.filter((item) => item.possoPreencher && (item.situacao === 'a-preencher' || item.situacao === 'devolvido'))
        .length,
    });
  }

  async function formDetail(_request, response, identity, id) {
    const result = await service.getForm(identity, id);
    const { form, campaign } = result;
    // devolvido: as respostas enviadas, para corrigir; em aprovação: as do pedido (revisão da C4.2)
    const previous = result.pendingAnswers ?? form.lastAnswers ?? null;
    sendJson(response, 200, {
      ...formSummary(result),
      campanha: campaignBody(campaign),
      aprovadores: { gestor: form.ownerLogin ?? 'RH (sem gestor)', rh: 'RH', diretoria: 'Diretoria' },
      motivoDevolucao: form.status === 'returned' ? form.returnReason : null,
      linhas: form.rows.map((row) => ({
        colaborador: row.collaboratorId,
        nome: row.name,
        funcao: row.jobFunction || '—',
        afastado: row.onLeave === true, // E-Q7
        marcaCentroCusto: row.costCenterMark ?? null, // QA da C4.2: "Sem centro de custo" / "Centro de custo inativo"
        local: row.locationName,
        atividade: row.activityName,
        emendar: row.bridge ?? previous?.[row.collaboratorId] ?? null,
      })),
      totais: totalsBody(totalsOf(form.rows, form.status === 'approved' ? null : (previous ?? {}))),
      podeEnviar: result.canSubmit,
      versao: form.version,
    });
  }

  async function submitForm(request, response, identity, id) {
    const body = await readBody(request, response, ['respostas', 'versao']);
    if (!Number.isInteger(body.versao) || body.versao < 1) {
      throw new ValidationError('invalid-version', 'Versão ausente ou inválida. Recarregue e tente novamente.', { field: 'versao' });
    }

    await service.submit(identity, id, { answers: body.respostas, expectedVersion: body.versao }, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/emenda/opcoes') return read ? [options] : null;
    if (path === '/api/emenda/campanhas') return read ? [listCampaigns] : method === 'POST' ? [openCampaign] : null;
    if (path === '/api/emenda/formularios') return read ? [myForms] : null;
    const campaign = /^\/api\/emenda\/campanhas\/([^/]+)(\/resumo\.csv)?$/.exec(path);
    if (campaign && ID_PATTERN.test(campaign[1])) return read ? [campaign[2] ? summaryCsv : campaignDetail, campaign[1]] : null;
    const form = /^\/api\/emenda\/formularios\/([^/]+)(\/envio)?$/.exec(path);
    if (form && ID_PATTERN.test(form[1])) {
      if (form[2]) return method === 'POST' ? [submitForm, form[1]] : null;
      return read ? [formDetail, form[1]] : null;
    }

    return null;
  }

  return async function holidayBridgeRoutes(request, response, next) {
    const route = match(request.method, response.locals.path);
    if (!route) {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      const [handler, id] = route;
      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
