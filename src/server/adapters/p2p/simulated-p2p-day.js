// Onda 3 / O3-3 — Dia FICTÍCIO de passagens para o simulador do P2P, SÓ em desenvolvimento e teste (nunca na homologação,
// que tem dado real: o simulador ligaria eventos inventados a pessoas reais). Usa as matrículas do cadastro de
// desenvolvimento (fictício) para que os eventos se liguem, e gera hoje e ontem:
// - a maioria entra de manhã pela catraca de entrada; alguns saem para o almoço e voltam; um sai no fim do turno;
// - um visitante (convite) entra pela portaria; uma matrícula que não existe no cadastro entra (fica sem ligação);
// - ontem: entradas e saídas completas (base para "presença × ponto").
// Só eventos até "agora" (o simulador filtra pela janela pedida). Mesma lista a cada chamada (o cursor é a posição).
import { SIMULATED_UNIT } from './simulated-p2p-transport.js';
import { addDays, localDateTime } from '../../core/time-clock/timeline.js';

const MAX_PEOPLE = 8;
const pad = (value) => String(value).padStart(2, '0');
const at = (date, hour, minute) => `${date}T${pad(hour)}:${pad(minute)}:00-03:00`;

const raw = (id, occurredAt, person, registration, local, point, direction) => ({
  event_id: id,
  occurred_at: occurredAt,
  person: { p2p_person_id: person, external_employee_id: registration },
  unit_id: SIMULATED_UNIT,
  unit_name: 'Unidade Fictícia',
  local,
  access_point_id: point,
  direction,
  result: 'granted',
  passage: 'pedestrian',
  vehicle: null,
});

/**
 * @param {{ registration: string, status: string, name?: string|null }[]} people cadastro de desenvolvimento (fictício)
 * @param {Date} now
 */
export function fictitiousDayEvents(people, now) {
  const chosen = people
    .filter((person) => person.status !== 'terminated' && person.registration && String(person.registration).length <= 30)
    .sort((a, b) => String(a.registration).localeCompare(String(b.registration)))
    .slice(0, MAX_PEOPLE);
  const today = localDateTime(now).date;
  const yesterday = addDays(today, -1);
  const tag = today.replaceAll('-', '');
  const list = [];
  chosen.forEach((person, index) => {
    const person2p = `person-dev-${index + 1}`;
    const minute = 40 + index * 3;
    list.push(
      raw(`resident-${tag}-y${index}a`, at(yesterday, 7, minute % 60), person2p, person.registration, 'LOCAL-FICT-A', 'fx-9001', 'entry'),
    );
    list.push(
      raw(`resident-${tag}-y${index}b`, at(yesterday, 17, 5 + index), person2p, person.registration, 'LOCAL-FICT-A', 'fx-9002', 'exit'),
    );
    list.push(
      raw(`resident-${tag}-t${index}a`, at(today, 7, minute % 60), person2p, person.registration, 'LOCAL-FICT-A', 'fx-9001', 'entry'),
    );
    if (index % 3 === 1) {
      list.push(raw(`resident-${tag}-t${index}b`, at(today, 12, index), person2p, person.registration, 'LOCAL-FICT-A', 'fx-9002', 'exit'));
      list.push(raw(`resident-${tag}-t${index}c`, at(today, 13, index), person2p, person.registration, 'LOCAL-FICT-B', 'fx-9003', 'entry'));
    }

    if (index === chosen.length - 1 && index > 0) {
      list.push(raw(`resident-${tag}-t${index}d`, at(today, 11, 30), person2p, person.registration, 'LOCAL-FICT-A', 'fx-9002', 'exit'));
    }
  });
  list.push(raw(`invite-${tag}-v1`, at(today, 9, 15), 'invite-dev-1', null, 'LOCAL-FICT-B', 'fx-9003', 'entry'));
  list.push(raw(`resident-${tag}-x1`, at(today, 8, 5), 'person-dev-x', '0000000', 'LOCAL-FICT-A', 'fx-9001', 'entry'));
  return list.filter((item) => Date.parse(item.occurred_at) <= now.getTime());
}
