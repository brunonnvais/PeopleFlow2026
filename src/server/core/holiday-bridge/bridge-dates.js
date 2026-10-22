// 1.1-C4.2 (45, passo 1; 6.2 "dias emendados") — data a emendar: sugerida pelo sistema e conferida no servidor.
import { localDate } from '../approvals/business-days.js';

const weekday = (ymd) => new Date(`${ymd}T12:00:00.000Z`).getUTCDay(); // 0 = domingo, 6 = sábado
const shift = (ymd, days) => new Date(Date.parse(`${ymd}T12:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * 6.2: "sugeridos pelo sistema (dia útil entre o feriado e o fim de semana)": feriado na terça → a segunda antes; na quinta →
 * a sexta depois. Nos outros dias não há dia entre o feriado e o fim de semana: sem sugestão (o RH informa).
 */
export function suggestBridgeDate(holidayDate) {
  const day = weekday(holidayDate);
  if (day === 2) return shift(holidayDate, -1);
  if (day === 4) return shift(holidayDate, 1);
  return null;
}

/** Dia útil (segunda a sexta). [ASSUNÇÃO TÉCNICA TEMPORÁRIA] os feriados não entram aqui (X-7). */
export const isBusinessDay = (ymd) => weekday(ymd) !== 0 && weekday(ymd) !== 6;

/** Hoje (aaaa-mm-dd, São Paulo). */
export const today = (now) => localDate(now);
