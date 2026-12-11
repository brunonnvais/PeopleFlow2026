// Onda 2 / B5 (05 [DEF]: "Faltas no D+1 com pedido de atestado; batidas inconsistentes"; [DEF 14/10] "Feriados do
// calendário (43) e dias emendados aprovados (45) não geram falta; o efeito no ponto vem do tipo de efeito escolhido (44)").
// Linha do tempo de UM colaborador, dia a dia: marcações importadas (B2/B2b), ausências aprovadas (B3), feriados e dias
// emendados; e as ocorrências que o RH confere.
//
// Ocorrências:
// - "Marcações ímpares" (batida inconsistente): número ímpar de marcações no dia. Regra objetiva, sempre ligada.
//   [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] ON2-12: o que mais conta como inconsistente (intervalo curto demais, marcação repetida).
// P-150 (Bruno, 10/12): a jornada e as faltas vêm do próprio AEJ, não de parâmetro.
// - "Falta": o AEJ apontou "falta não justificada" (registro 07, código 2) no dia, e o PeopleFlow não tem ausência aprovada,
//   feriado nem dia emendado que "não gera falta" nesse dia. Só no D+1 (o dia já passou).
// - "Atraso": o dia tem horário contratual no AEJ (registro 04, pela marcação da primeira entrada). Cada entrada é comparada
//   com a entrada do par correspondente do horário. Há atraso quando uma entrada passa da tolerância por marcação, ou quando a
//   soma dos atrasos do dia passa da tolerância diária. Os valores são parâmetros: 5 min por marcação e 10 min por dia (Bruno,
//   10/12; a regra do art. 58, § 1º, da CLT). [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] só as entradas contam (saída antecipada não
//   vira ocorrência).
// - Dia de trabalho: tem horário no AEJ ou falta apontada → sim; DSR (1) ou folga compensatória de feriado (4) → não; sem
//   nada no AEJ, dentro do período importado → não; fora dele → não se sabe (null).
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
/** Códigos do registro 07 do AEJ usados aqui (leiaute do AEJ). */
const AEJ_ABSENT = '2';
const AEJ_DAY_OFF = new Set(['1', '4']);
export const MAX_TIMELINE_DAYS = 62;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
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

const minutesOrNull = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);

/** Política do ponto: só as tolerâncias são parâmetro (null = sem valor; o atraso não roda). A falta vem do AEJ. */
export function punchPolicy({ lateToleranceMinutes = null, dailyToleranceMinutes = null } = {}) {
  const perMark = minutesOrNull(lateToleranceMinutes);
  const perDay = minutesOrNull(dailyToleranceMinutes);
  return Object.freeze({
    lateToleranceMinutes: perMark,
    dailyToleranceMinutes: perDay,
    absenceRuleOn: true,
    lateRuleOn: perMark !== null && perDay !== null,
  });
}

/** Atraso do dia contra o horário do AEJ: cada entrada × a entrada do par de mesma ordem. */
export function isLate(dayPunches, schedule, policy) {
  const entries = dayPunches.some((punch) => punch.kind)
    ? dayPunches.filter((punch) => punch.kind === 'E')
    : dayPunches.filter((_punch, index) => index % 2 === 0); // sem o tipo (AFD), as posições ímpares são entradas
  let total = 0;
  for (let index = 0; index < Math.min(entries.length, schedule.pairs.length); index += 1) {
    const delay = Math.max(0, minutes(entries[index].time) - minutes(schedule.pairs[index].entry));
    if (delay > policy.lateToleranceMinutes) return true;
    total += delay;
  }

  return total > policy.dailyToleranceMinutes;
}

/**
 * @param {{ from: string, to: string, today: string,
 *   punches: { occurredAt: string, markKind?: string|null }[],
 *   absences: { from: string, to: string, typeName: string }[],
 *   holidays: Map<string, string[]>,
 *   bridgeDays: Map<string, { effectType: { name?: string, generatesAbsence?: string }|null }>,
 *   coverage: { from: string, to: string }|null,
 *   journal?: Map<string, { scheduleCode: string, durationMinutes: number, pairs: { entry: string, exit: string }[] }>,
 *   aejAbsences?: Map<string, string[]>,
 *   justified?: Map<string, Set<string>>,
 *   exempt?: boolean,
 *   policy: ReturnType<typeof punchPolicy> }} input
 * `coverage`: primeiro e último dia com marcação importada da empresa do colaborador (null = nada importado).
 * `journal`: data → horário contratual do AEJ (04). `aejAbsences`: data → códigos do registro 07 do AEJ.
 * `justified`: data → ocorrências já justificadas (aprovadas).
 * `exempt`: "Dispensado de registro de ponto" (Bruno, 11/12): nunca gera falta; [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] nem atraso
 * (sem controle de jornada, não há horário a cumprir). Marcações ímpares continuam, se houver marcação.
 */
export function buildTimeline({
  from,
  to,
  today,
  punches,
  absences,
  holidays,
  bridgeDays,
  coverage,
  journal = new Map(),
  aejAbsences = new Map(),
  justified = new Map(),
  exempt = false,
  policy,
}) {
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
    const covered = coverage !== null && coverage.from <= date && date <= coverage.to;
    const schedule = journal.get(date) ?? null;
    const codes = aejAbsences.get(date) ?? [];
    const workday =
      schedule !== null || codes.includes(AEJ_ABSENT) ? true : codes.some((code) => AEJ_DAY_OFF.has(code)) || covered ? false : null;
    const occurrences = [];

    if (dayPunches.length % 2 === 1) occurrences.push(OCCURRENCE.oddPunches);
    const excused = absence !== null || holidayNames.length > 0 || bridgeExcuses;
    // D+1: só dias que já passaram
    if (!exempt && policy.absenceRuleOn && codes.includes(AEJ_ABSENT) && date < today && !excused) occurrences.push(OCCURRENCE.absent);
    if (
      !exempt &&
      policy.lateRuleOn &&
      schedule !== null &&
      dayPunches.length > 0 &&
      absence === null &&
      isLate(dayPunches, schedule, policy)
    ) {
      occurrences.push(OCCURRENCE.late);
    }

    const done = justified.get(date) ?? new Set();
    days.push(
      Object.freeze({
        date,
        weekday: weekdayOfIso(date),
        workday,
        schedule: schedule ? Object.freeze({ code: schedule.scheduleCode, pairs: schedule.pairs }) : null,
        aejAbsences: Object.freeze([...codes]),
        punches: Object.freeze(dayPunches),
        absence: absence ? Object.freeze({ typeName: absence.typeName }) : null,
        holidays: Object.freeze(holidayNames),
        bridge: bridge ? Object.freeze({ effectName: bridge.effectType?.name ?? null, generatesAbsence: !bridgeExcuses }) : null,
        covered,
        exempt,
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
