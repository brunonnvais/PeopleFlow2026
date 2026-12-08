// Onda 2 / B1 (04 × 43 × 45) — Dias que não são de trabalho para UM colaborador: feriados do calendário (43) que alcançam a
// abrangência dele e dias emendados APROVADOS para ele (45). v2.4 (04) [DEF 14/10]: "Feriados do calendário (43) e dias
// emendados aprovados (45) entram na contagem de dias e na checagem de sobreposição."
// Abrangência (6.2): empresa, filial ou Local, vinda da cópia dos centros de custo — a do colaborador sai do centro de custo
// dele (os mesmos códigos que o cadastro de feriados oferece: empresa, empresa.filial e Local).

/** Abrangência do colaborador pelo centro de custo dele (registro da cópia do Vértice). Sem centro de custo: null. */
export function collaboratorScope(center) {
  if (!center) return null;
  return Object.freeze({
    empresa: center.companyCode ?? null,
    filial: center.companyCode && center.branchCode ? `${center.companyCode}.${center.branchCode}` : null,
    local: center.locationCode ?? null,
  });
}

/**
 * Feriados ativos que alcançam a abrangência, por data. Sem abrangência (colaborador sem centro de custo), nenhum feriado
 * alcança: quem não está na estrutura aparece em Pendências, e o motor não supõe a empresa dele.
 * @param {{ name: string, active: boolean, data: { date: string, scopeLevel: string, scopeCode: string } }[]} holidays
 * @returns {Map<string, string[]>} data (aaaa-mm-dd) → nomes dos feriados
 */
export function holidaysForScope(holidays, scope) {
  const result = new Map();
  if (!scope) return result;
  for (const holiday of holidays) {
    if (holiday.active !== true) continue;
    const { date, scopeLevel, scopeCode } = holiday.data ?? {};
    if (!date || !Object.hasOwn(scope, scopeLevel) || scope[scopeLevel] === null || scope[scopeLevel] !== scopeCode) continue;
    result.set(date, [...(result.get(date) ?? []), holiday.name]);
  }

  return result;
}

/**
 * Dias emendados aprovados para o colaborador (45, passo 8: "os colaboradores aprovados com Emendar = Sim geram dias
 * emendados"): formulário aprovado e a linha dele com Emendar = Sim. Leva o tipo de efeito guardado na campanha (T4).
 * @param {{ id: string, bridgeDate: string, effectType: object }[]} campaigns
 * @param {{ campaignId: string, status: string, rows: { collaboratorId: string, bridge: boolean|null }[] }[]} forms
 * @returns {Map<string, { campaignId: string, effectType: object }>} data → campanha e efeito
 */
export function approvedBridgeDays(campaigns, forms, collaboratorId) {
  const byId = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
  const result = new Map();
  for (const form of forms) {
    if (form.status !== 'approved') continue;
    const campaign = byId.get(form.campaignId);
    if (!campaign?.bridgeDate) continue;
    if (!form.rows.some((row) => row.collaboratorId === collaboratorId && row.bridge === true)) continue;
    result.set(campaign.bridgeDate, Object.freeze({ campaignId: campaign.id, effectType: campaign.effectType ?? null }));
  }

  return result;
}
