// Limite de tentativas de login por chave (origem + login). [DECISÃO TÉCNICA DE SEGURANÇA] contra força bruta.
// Estado em memória do processo: suficiente para uma instância (PM2 em modo único); vários processos exigiriam estado
// compartilhado — [PENDENTE — PADRÃO DA CASA] (topologia de produção).

/**
 * @param {{ maxFailures?: number, windowMs?: number, clock?: () => Date }} [options]
 */
export function createAttemptLimiter({ maxFailures = 5, windowMs = 15 * 60_000, clock = () => new Date() } = {}) {
  const failures = new Map();

  const recent = (key) => {
    const now = clock().getTime();
    const list = (failures.get(key) ?? []).filter((time) => now - time < windowMs);
    if (list.length === 0) {
      failures.delete(key);
    } else {
      failures.set(key, list);
    }

    return list;
  };

  return Object.freeze({
    isBlocked: (key) => recent(key).length >= maxFailures,
    registerFailure(key) {
      failures.set(key, [...recent(key), clock().getTime()]);
    },
    reset(key) {
      failures.delete(key);
    },
  });
}
