// AK-4 (Bruno, 26/11) — Leitura de uma janela de eventos do P2P pela porta da origem (API real ou simulador), seguindo o
// "consumo sugerido" da API v1: janelas de até 7 dias, todas as páginas com os mesmos filtros e o cursor, deduplicação por
// event_id (o cursor pode trazer de novo um evento já visto, e o log gravado atrasado aparece numa página seguinte).
// Item inválido não entra: vira falha com o event_id e o motivo. 429 → espera o Retry-After e tenta de novo (até maxRetries).
// Ainda não grava nem agenda nada: a leitura agendada e a ligação com o cadastro (AK-5) vêm depois do aceite da Onda 1.
import { P2pRateLimitedError, parseAccessEvent, splitWindow } from './p2p-contract.js';

const MAX_PAGES_PER_WINDOW = 2_000; // proteção contra cursor que não termina

/**
 * @param {{ accessEventsPage: Function }} source porta da origem
 * @param {{ from: Date, to: Date, pageSize?: number, maxRetries?: number, sleep?: (ms: number) => Promise<void> }} options
 * @returns {Promise<{ events: object[], failures: { eventId: string|null, reason: string }[],
 *   counts: { pages: number, received: number, duplicates: number, invalid: number, waits: number } }>}
 */
export async function readAccessEvents(source, { from, to, pageSize = 500, maxRetries = 3, sleep = defaultSleep }) {
  const seen = new Map();
  const failures = [];
  const counts = { pages: 0, received: 0, duplicates: 0, invalid: 0, waits: 0 };

  const fetchPage = async (request) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await source.accessEventsPage(request);
      } catch (error) {
        if (!(error instanceof P2pRateLimitedError) || attempt >= maxRetries) throw error;
        counts.waits += 1;
        await sleep(error.details.retryAfterSeconds * 1000);
      }
    }
  };

  for (const window of splitWindow(from, to)) {
    let cursor = null;
    for (let page = 0; ; page += 1) {
      if (page >= MAX_PAGES_PER_WINDOW) throw new Error(`P2P: a janela passou de ${MAX_PAGES_PER_WINDOW} páginas.`);
      const result = await fetchPage({ from: window.from, to: window.to, cursor, limit: pageSize });
      counts.pages += 1;
      for (const item of result.items) {
        counts.received += 1;
        const parsed = parseAccessEvent(item);
        if (!parsed.ok) {
          counts.invalid += 1;
          failures.push({ eventId: parsed.eventId, reason: parsed.reason });
        } else if (seen.has(parsed.record.eventId)) {
          counts.duplicates += 1;
        } else {
          seen.set(parsed.record.eventId, parsed.record);
        }
      }

      if (!result.hasMore) break;
      cursor = result.nextCursor;
    }
  }

  return { events: [...seen.values()], failures, counts };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
