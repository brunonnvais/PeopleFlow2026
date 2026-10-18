// Geradores de dados SINTÉTICOS para testes. Nenhum dado real (CLAUDE.md, LGPD).

/** CPF com dígitos verificadores corretos, gerado a partir de 9 dígitos de teste (nunca um CPF real conhecido). */
export function syntheticCpf(base9) {
  const digits = String(base9).padStart(9, '0').split('').map(Number);
  for (const length of [9, 10]) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += digits[index] * (length + 1 - index);
    }

    const rest = (sum * 10) % 11;
    digits.push(rest === 10 ? 0 : rest);
  }

  return digits.join('');
}

/** Relógio fixo para testes determinísticos. */
export const fixedClock = () => new Date('2026-10-07T12:00:00Z');

/** 1.1-B (46): etiquetas de regime FICTÍCIAS usadas pelas massas de teste (CLT é o padrão e não tem etiqueta). */
export const TEST_REGIME_TAGS = Object.freeze([
  { id: 'tag-clt-teste', name: 'CLT (teste)' },
  { id: 'tag-pj', name: 'PJ' },
  { id: 'tag-terceiro', name: 'Terceiro' },
  { id: 'tag-estagio', name: 'Estágio' },
]);
export const testRegimeTags = Object.freeze({ activeTags: async () => TEST_REGIME_TAGS.map((tag) => ({ ...tag })) });

/** Gerador sequencial de ids. */
export function sequentialIds(prefix = 'id') {
  let sequence = 0;
  return () => `${prefix}-${(sequence += 1)}`;
}
