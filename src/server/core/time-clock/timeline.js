// Onda 2 / B5 (05 [DEF]: "Faltas no D+1 com pedido de atestado; batidas inconsistentes"; [DEF 14/10] "Feriados do
// calendário (43) e dias emendados aprovados (45) não geram falta; o efeito no ponto vem do tipo de efeito escolhido (44)").
// Linha do tempo de UM colaborador, dia a dia: marcações importadas (B2/B2b), ausências aprovadas (B3), feriados e dias
// emendados; e as ocorrências que o RH confere.
//
// Ocorrências:
// - "Marcações ímpares" (batida inconsistente): número ímpar de marcações no dia. Regra objetiva, sempre ligada.
//   [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] ON2-12: o que mais conta como inconsistente (intervalo curto demais, marcação repetida).
// - "Falta": dia de trabalho sem nenhuma marcação, sem ausência aprovada, sem feriado e sem dia emendado que "não gera falta".
//   Só aparece no D+1 (o dia já passou) e só dentro do período coberto pelos arquivos importados da empresa (antes do primeiro
//   e depois do último arquivo não há como saber). Depende dos dias de trabalho (parâmetro sem valor, ON2-12): sem ele, não roda.
// - "Atraso": primeira marcação do dia depois do horário de entrada + tolerância (parâmetros sem valor, ON2-12): sem eles,
//   não roda.
// O horário local é o de Brasília (America/Sao_Paulo) [ASSUNÇÃO TÉCNICA TEMPORÁRIA]: as unidades (Anhanguera, Ceagesp) estão
// todas nesse fuso; o arquivo traz o fuso de cada marcação, mas a tabela guarda o instante.

export const TIMEZONE = 'America/Sao_Paulo';
export const OCCURRENCE = Object.freeze({
  absent: 'falta',
  late: 'atraso',
  oddPunches: 'marcacoes-impares',
});
export const OCCURRENCE_LABELS = Object.freeze({
  [OCCURRENCE.absent]: 'Falta',
  [OCCURRENCE.late]: 'Atraso',
  [OCCURRENCE.oddPunches]: 'Marcações ímpares',
});
/** Dias de trabalho (parâmetro ON2-12): rótulo → dias da semana (0 = domingo). */
export const WORKDAY_OPTIONS = Object.freeze({
  'Segunda a sexta': Object.freeze([1, 2, 3, 4, 5]),
  'Segunda a sábado': Object.freeze([1, 2, 3, 4, 5, 6]),
});
export const MAX_TIMELINE_DAYS = 62;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const localParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Instante → { date: aaaa-mm-dd, time: hh:mm } no horário de Brasília. */
export function localDateTime(instant) {
  const parts = Object.fromEntries(localParts.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export const isIsoDate = (value) =>
  typeof value === 'string' && DATE.test(value) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

export function addDays(iso, days) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const weekdayOfIso = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Política do ponto a partir dos parâmetros (null = sem valor; a regra correspondente não roda). */
export function punchPolicy({ workdays = null, entryTime = null, lateToleranceMinutes = null } = {}) {
  const days = typeof workdays === 'string' && Object.hasOwn(WORKDAY_OPTIONS, workdays) ? new Set(WORKDAY_OPTIONS[workdays]) : null;
  const entry = typeof entryTime === 'string' && TIME.test(entryTime) ? entryTime : null;
  const tolerance = Number.isSafeInteger(lateToleranceMinutes) && lateToleranceMinutes >= 0 ? lateToleranceMinutes : null;
  return Object.freeze({
    workdays: days,
    entryTime: entry,
    lateToleranceMinutes: tolerance,
    absenceRuleOn: days !== null,
    lateRuleOn: entry !== null && tolerance !== null,
  });
}

/**
 * @param {{ from: string, to: string, today: string,
 *   punches: { occurredAt: string, markKind?: string|null }[],
 *   absences: { from: string, to: string, typeName: string }[],
 *   holidays: Map<string, string[]>,
 *   bridgeDays: Map<string, { effectType: { name?: string, generatesAbsence?: string }|null }>,
 *   coverage: { from: string, to: string }|null,
 *   justified?: Map<string, Set<string>>,
 *   policy: ReturnType<typeof punchPolicy> }} input
 * `coverage`: primeiro e último dia com marcação importada da empresa do colaborador (null = nada importado).
 * `justified`: data → ocorrências já justificadas (aprovadas).
 */
export function buildTimeline({ from, to, today, punches, absences, holidays, bridgeDays, coverage, justified = new Map(), policy }) {
  const byDate = new Map();
  for (const punch of punches) {
    const local = localDateTime(punch.occurredAt);
    if (local.date < from || local.date > to) continue;
    byDate.set(local.date, [...(byDate.get(local.date) ?? []), { time: local.time, kind: punch.markKind ?? null }]);
  }

  const days = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const dayPunches = (byDate.get(date) ?? []).sort((a, b) => a.time.localeCompare(b.time));
    const absence = absences.find((item) => item.from <= date && date <= item.to) ?? null;
    const holidayNames = holidays.get(date) ?? [];
    const bridge = bridgeDays.get(date) ?? null;
    const bridgeExcuses = bridge !== null && bridge.effectType?.generatesAbsence !== 'Sim';
    const workday = policy.workdays === null ? null : policy.workdays.has(weekdayOfIso(date));
    const covered = coverage !== null && coverage.from <= date && date <= coverage.to;
    const occurrences = [];

    if (dayPunches.length % 2 === 1) occurrences.push(OCCURRENCE.oddPunches);
    const excused = absence !== null || holidayNames.length > 0 || bridgeExcuses;
    // D+1: só dias que já passaram
    if (policy.absenceRuleOn && workday && covered && date < today && dayPunches.length === 0 && !excused) {
      occurrences.push(OCCURRENCE.absent);
    }

    if (policy.lateRuleOn && dayPunches.length > 0 && absence === null) {
      if (minutes(dayPunches[0].time) > minutes(policy.entryTime) + policy.lateToleranceMinutes) occurrences.push(OCCURRENCE.late);
    }

    const done = justified.get(date) ?? new Set();
    days.push(
      Object.freeze({
        date,
        weekday: weekdayOfIso(date),
        workday,
        punches: Object.freeze(dayPunches),
        absence: absence ? Object.freeze({ typeName: absence.typeName }) : null,
        holidays: Object.freeze(holidayNames),
        bridge: bridge ? Object.freeze({ effectName: bridge.effectType?.name ?? null, generatesAbsence: !bridgeExcuses }) : null,
        covered,
        occurrences: Object.freeze(
          occurrences.map((kind) => Object.freeze({ kind, label: OCCURRENCE_LABELS[kind], justified: done.has(kind) })),
        ),
      }),
    );
  }

  return Object.freeze(days);
}

/** Período válido para a linha do tempo (datas inclusivas, até MAX_TIMELINE_DAYS dias). */
export function checkPeriod(from, to) {
  if (!isIsoDate(from) || !isIsoDate(to)) return { ok: false, message: 'Informe o período (data inicial e final).' };
  if (to < from) return { ok: false, message: 'A data final é anterior à inicial.' };
  if (addDays(from, MAX_TIMELINE_DAYS - 1) < to) return { ok: false, message: `O período tem até ${MAX_TIMELINE_DAYS} dias.` };
  return { ok: true };
}
