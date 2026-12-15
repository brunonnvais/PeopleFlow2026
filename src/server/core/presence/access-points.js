// Onda 3 / O3-1 (07 [DEF]: "Cadastro das barreiras por tipo e unidade, para distinguir 'está no site' de 'está no posto'").
// Cadastro do RH, no padrão dos outros (ativo/inativo; outra pessoa do RH aprova, P-125).
//
// - Tipo e unidade: listas fechadas com o que a v2.4 cita (06: pórtico, portaria interna/P2, recepção, sala ADM; Anhanguera e
//   Ceagesp). [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] ON3-1: a lista completa de barreiras, tipos e unidades.
// - "Mostra que a pessoa está": no site (chegou à unidade) ou no posto (no local de trabalho). Escolhido em cada ponto, sem
//   regra automática por tipo (ON3-1).
// - Código no P2P: o identificador da barreira nos eventos da API do P2P (D27, contrato em aberto). Opcional até o contrato;
//   sem ele, os eventos daquela barreira não se ligam a este cadastro. [PROPOSTA TÉCNICA]
// Nada de imagem, template ou dado biométrico: só a barreira (P4).
import { ValidationError } from '../shared/errors.js';
import { normalizeText } from '../shared/values.js';

export const ACCESS_POINT_REGISTER = 'access-points';
export const ACCESS_POINT_KINDS = Object.freeze({
  portico: 'Pórtico',
  'portaria-interna': 'Portaria interna (P2)',
  recepcao: 'Recepção',
  'sala-adm': 'Sala ADM',
});
export const ACCESS_POINT_UNITS = Object.freeze({ anhanguera: 'Anhanguera', ceagesp: 'Ceagesp' });
export const PRESENCE_LEVELS = Object.freeze({ site: 'No site (chegou à unidade)', posto: 'No posto (no local de trabalho)' });
const MAX_NAME = 100;
const P2P_CODE = /^[A-Za-z0-9._-]{1,64}$/;

/** Entrada da tela (nome, tipo, unidade, indica, codigoP2p) → registro. Todos os erros de uma vez. */
export function parseAccessPoint(input = {}) {
  const errors = [];
  const name = normalizeText(String(input.nome ?? ''));
  if (name === '' || name.length > MAX_NAME) errors.push({ field: 'nome', message: `Informe o nome (até ${MAX_NAME} caracteres).` });
  const kind = String(input.tipo ?? '').trim();
  if (!Object.hasOwn(ACCESS_POINT_KINDS, kind)) errors.push({ field: 'tipo', message: 'Escolha o tipo da barreira.' });
  const unit = String(input.unidade ?? '').trim();
  if (!Object.hasOwn(ACCESS_POINT_UNITS, unit)) errors.push({ field: 'unidade', message: 'Escolha a unidade.' });
  const level = String(input.indica ?? '').trim();
  if (!Object.hasOwn(PRESENCE_LEVELS, level)) {
    errors.push({ field: 'indica', message: 'Escolha o que a passagem mostra: no site ou no posto.' });
  }

  const p2pCode = String(input.codigoP2p ?? '').trim();
  if (p2pCode !== '' && !P2P_CODE.test(p2pCode)) {
    errors.push({ field: 'codigoP2p', message: 'O código no P2P tem até 64 letras, números, ponto, traço ou sublinhado.' });
  }

  if (errors.length > 0) throw new ValidationError('invalid-access-point', errors[0].message, { field: errors[0].field, errors });
  return { name, data: { kind, unit, level, p2pCode: p2pCode || null } };
}

/** Texto de tela (lista, pedido de aprovação e trilha): sempre legível. */
export const presentAccessPoint = (record) => ({
  name: record.name,
  kind: ACCESS_POINT_KINDS[record.data.kind] ?? '—',
  unit: ACCESS_POINT_UNITS[record.data.unit] ?? '—',
  level: PRESENCE_LEVELS[record.data.level] ?? '—',
  p2pCode: record.data.p2pCode ?? '',
});

/** Valores do formulário de edição. */
export const accessPointInput = (record) => ({
  tipo: record.data.kind ?? '',
  unidade: record.data.unit ?? '',
  indica: record.data.level ?? '',
  codigoP2p: record.data.p2pCode ?? '',
});
