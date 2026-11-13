// Limite de tentativas de login por chave. [DECISÃO TÉCNICA DE SEGURANÇA] contra força bruta.
// - tryAcquire conta a tentativa ANTES de qualquer espera (consulta, scrypt): requisições simultâneas não escapam do limite.
// - Memória limitada: entradas vencidas são varridas e, acima de maxKeys, as mais antigas saem primeiro.
// Estado em memória do processo: suficiente para uma instância (PM2 em modo único); vários processos exigiriam estado
// compartilhado — [PENDENTE — PADRÃO DA CASA] (topologia de produção).

/**
 * maxAttempts = 0 desliga o limite (1.2.2, revisão de 07/11): o limite por IP só vale quando o IP é confiável — no Docker
 * Desktop todo acesso chega com o mesmo endereço interno e o limite por IP trava a empresa inteira.
 * @param {{ maxAttempts?: number, windowMs?: number, maxKeys?: number, clock?: () => Date }} [options]
 */
export function createAttemptLimiter({ maxAttempts = 5, windowMs = 15 * 60_000, maxKeys = 10_000, clock = () => new Date() } = {}) {
  if (maxAttempts === 0) return OFF;
  const attempts = new Map();
  const now = () => clock().getTime();

  const recent = (key) => (attempts.get(key) ?? []).filter((time) => now() - time < windowMs);

  function prune() {
    if (attempts.size <= maxKeys) {
      return;
    }

    for (const key of [...attempts.keys()]) {
      if (recent(key).length === 0) attempts.delete(key);
    }

    // Ainda acima do teto: descarta as chaves mais antigas (ordem de inserção do Map).
    for (const key of attempts.keys()) {
      if (attempts.size <= maxKeys) break;
      attempts.delete(key);
    }
  }

  return Object.freeze({
    /** Registra a tentativa e devolve true; se o limite já foi atingido, devolve false e não registra. */
    tryAcquire(key) {
      const list = recent(key);
      if (list.length >= maxAttempts) {
        attempts.set(key, list);
        return false;
      }

      attempts.delete(key); // reinsere no fim: as chaves usadas por último são as últimas a sair
      attempts.set(key, [...list, now()]);
      prune();
      return true;
    },

    /** Segundos até a chave aceitar nova tentativa (0 se já aceita): quando a tentativa mais antiga da janela vencer. */
    retryAfterSeconds(key) {
      const list = recent(key);
      if (list.length < maxAttempts) return 0;
      return Math.max(1, Math.ceil((list[0] + windowMs - now()) / 1000));
    },

    /** Devolve uma tentativa (ex.: login certo não conta para o limite por origem). */
    release(key) {
      const list = recent(key);
      list.pop();
      if (list.length === 0) attempts.delete(key);
      else attempts.set(key, list);
    },

    reset(key) {
      attempts.delete(key);
    },

    /** Para testes e observabilidade: quantas chaves estão em memória. */
    get size() {
      return attempts.size;
    },
  });
}

/** Limite desligado: aceita tudo e não guarda nada. */
const OFF = Object.freeze({
  off: true,
  tryAcquire: () => true,
  retryAfterSeconds: () => 0,
  release() {},
  reset() {},
  size: 0,
});

/**
 * 1.2.2 (revisão de 07/11, item 1.1): espera progressiva por conta, no lugar do bloqueio. [DECISÃO TÉCNICA DE SEGURANÇA]
 * - A chave é só a conta (login): o IP não separa ninguém atrás do Docker Desktop, e a espera não tranca — no pior caso a
 *   pessoa espera maxMs e tenta de novo. Com isso, ninguém consegue deixar a conta de outra pessoa inacessível.
 * - Cada tentativa avaliada conta como erro ANTES da verificação da senha (requisições simultâneas não escapam); o login
 *   certo zera (reset). Depois de freeFailures erros, a próxima tentativa só é avaliada após baseMs × 2^(n − freeFailures),
 *   até maxMs. Tentativa dentro da espera não é avaliada nem aumenta a espera.
 * - Erros esquecidos depois de forgetMs sem nenhuma tentativa avaliada. Memória limitada como no limite por origem.
 * @param {{ freeFailures?: number, baseMs?: number, maxMs?: number, forgetMs?: number, maxKeys?: number, clock?: () => Date }} [options]
 */
export function createProgressiveDelay({
  freeFailures = 3,
  baseMs = 1000,
  maxMs = 30_000,
  forgetMs = 15 * 60_000,
  maxKeys = 10_000,
  clock = () => new Date(),
} = {}) {
  const entries = new Map(); // chave → { failures, lastAt, nextAt }
  const now = () => clock().getTime();
  const delayFor = (failures) => (failures < freeFailures ? 0 : Math.min(maxMs, baseMs * 2 ** (failures - freeFailures)));

  const current = (key) => {
    const entry = entries.get(key);
    if (entry && now() - entry.lastAt >= forgetMs) {
      entries.delete(key);
      return null;
    }

    return entry ?? null;
  };

  function prune() {
    if (entries.size <= maxKeys) return;
    for (const key of [...entries.keys()]) current(key);
    for (const key of entries.keys()) {
      if (entries.size <= maxKeys) break;
      entries.delete(key);
    }
  }

  return Object.freeze({
    /** false = ainda na espera (não conta); true = tentativa contada (devolve-se com reset se der certo). */
    tryAcquire(key) {
      const entry = current(key);
      const at = now();
      if (entry && at < entry.nextAt) return false;
      const failures = (entry?.failures ?? 0) + 1;
      entries.delete(key);
      entries.set(key, { failures, lastAt: at, nextAt: at + delayFor(failures) });
      prune();
      return true;
    },

    retryAfterSeconds(key) {
      const entry = current(key);
      return entry && now() < entry.nextAt ? Math.max(1, Math.ceil((entry.nextAt - now()) / 1000)) : 0;
    },

    /** Quantos erros seguidos a conta tem (o login certo zera). */
    failures(key) {
      return current(key)?.failures ?? 0;
    },

    reset(key) {
      entries.delete(key);
    },

    get size() {
      return entries.size;
    },
  });
}
