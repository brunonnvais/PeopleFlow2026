// Porta dos eventos do eSocial normalizados (F41) sobre Prisma/MySQL. O XML original não é guardado (P-27).
// O payload contém CPF e valores do S-1200: proteção em repouso [PENDENTE — PADRÃO DA CASA]; leitura só pelos casos de uso.

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaEsocialEventStore({ db }) {
  return Object.freeze({
    async has(eventId) {
      return (await db().esocialEvent.count({ where: { eventId } })) > 0;
    },

    async insert(event) {
      await db().esocialEvent.create({ data: { eventId: event.eventId, type: event.type, payload: event } });
    },

    async list() {
      return (await db().esocialEvent.findMany({ orderBy: { eventId: 'asc' } })).map((row) => row.payload);
    },
  });
}
