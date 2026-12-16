// NSI-12 — Dia FICTÍCIO de marcações para o simulador do RHiD, SÓ em desenvolvimento e teste (nunca na homologação nem nos
// pilotos, que têm dado real: o simulador ligaria marcações inventadas a pessoas reais). Usa os CPFs do cadastro de
// desenvolvimento (fictício) de UMA empresa fictícia, para que as marcações se liguem pelo CPF + empresa (D55):
// - ontem: entrada de manhã e saída no fim do turno, para todos os escolhidos;
// - hoje: entrada de manhã; alguns saem e voltam do almoço; só o que já aconteceu ("agora" em São Paulo).
// O NSR é determinístico e cresce com o tempo (dia × 100 + a ordem do horário no dia): a marcação de mais tarde sempre tem NSR
// maior, então a leitura incremental pelo NSR nunca pula uma marcação que "acontece" depois.
import { addDays, localDateTime } from '../../core/time-clock/timeline.js';

export const SIMULATED_DAY_DEVICE = Object.freeze({ id: 7099, serial: 'REPSIMRHIDDEV0001', timezone: 'America/Sao_Paulo' });
const MAX_PEOPLE = 8;
const EPOCH = Date.parse('2026-01-01T12:00:00Z');
const pad = (value) => String(value).padStart(2, '0');
const dayNumber = (date) => Math.round((Date.parse(`${date}T12:00:00Z`) - EPOCH) / 86_400_000);

/**
 * @param {{ code: string, establishmentType?: string, establishment?: string|null }[]} companies cadastro de empresas (fictícias)
 * @param {{ cpf?: string|null, companyCode?: string|null, status?: string }[]} people cadastro de desenvolvimento (fictício)
 * @param {Date} now
 * @returns {{ establishment: string, punches: { nsr: number, at: string, cpf: string }[] } | null}
 */
export function fictitiousRhidDay(companies, people, now) {
  const active = people.filter((person) => person.status !== 'terminated' && /^\d{11}$/.test(String(person.cpf ?? '')));
  const company = companies.find(
    (item) =>
      item.establishmentType === 'cnpj' &&
      /^\d{14}$/.test(String(item.establishment ?? '')) &&
      active.some((p) => p.companyCode === item.code),
  );
  if (!company) return null;
  const chosen = active
    .filter((person) => person.companyCode === company.code)
    .sort((a, b) => String(a.cpf).localeCompare(String(b.cpf)))
    .slice(0, MAX_PEOPLE);
  const { date: today, time: nowTime } = localDateTime(now);
  const yesterday = addDays(today, -1);
  const day = (date, entries) =>
    entries
      .sort((a, b) => a.time.localeCompare(b.time) || a.cpf.localeCompare(b.cpf))
      .map((item, index) => ({ nsr: dayNumber(date) * 100 + index + 1, at: `${date}T${item.time}:00-0300`, cpf: item.cpf }));

  const before = [];
  const current = [];
  chosen.forEach((person, index) => {
    const cpf = String(person.cpf);
    before.push({ time: `07:${pad(40 + index * 2)}`, cpf }, { time: `17:${pad(5 + index)}`, cpf });
    current.push({ time: `07:${pad(40 + index * 2)}`, cpf });
    if (index % 3 === 1) current.push({ time: `12:${pad(index)}`, cpf }, { time: `13:${pad(index)}`, cpf });
  });
  // só o que já aconteceu hoje; a ordem dos NSR de hoje é a do dia inteiro (estável ao longo do dia)
  const todayPunches = day(today, current).filter((punch) => punch.at.slice(11, 16) <= nowTime);
  return { establishment: company.establishment, punches: [...day(yesterday, before), ...todayPunches] };
}
