// 1.1-C4.1 (X-3, assunção do Bruno de 21/10): prazo da Central em dias úteis. [ASSUNÇÃO TÉCNICA TEMPORÁRIA] dia útil = segunda
// a sexta, no fuso de São Paulo. Os feriados do cadastro (43) ainda não entram: cada feriado tem abrangência (empresa, filial
// ou Local) e o pedido não tem uma — entra quando a regra for definida.
const TIME_ZONE = 'America/Sao_Paulo';

/** AAAA-MM-DD no fuso de São Paulo. */
export const localDate = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date(date));

const weekday = (ymd) => new Date(`${ymd}T12:00:00.000Z`).getUTCDay(); // 0 = domingo, 6 = sábado
const nextDay = (ymd) => new Date(Date.parse(`${ymd}T12:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);

/** Último dia do prazo: `days` dias úteis depois do dia de início (o dia de início não conta). */
export function dueDate(startIso, days) {
  let ymd = localDate(startIso);
  let remaining = days;
  while (remaining > 0) {
    ymd = nextDay(ymd);
    if (weekday(ymd) !== 0 && weekday(ymd) !== 6) remaining -= 1;
  }

  return ymd;
}

/** Vencido: hoje (São Paulo) depois do último dia do prazo. */
export const isOverdue = (startIso, days, now = new Date()) => localDate(now) > dueDate(startIso, days);
