// Consulta de grid (F38) em SQL parametrizado para MySQL 8.4. Identificadores (tabela e colunas) vêm SÓ do mapa fixo do
// adaptador, nunca do navegador; valores sempre como parâmetros. Texto comparado com a collation do próprio MySQL
// (utf8mb4_0900_ai_ci: sem acento e sem maiúscula), sem lógica própria (ajuste 3 do plano), com LIKE ... ESCAPE '!'
// (lição B1 do protótipo: no MySQL, '\' não serve de escape). Desempate estável pelo id.
import { Prisma } from '@prisma/client';

const AI_CI = Prisma.raw('COLLATE utf8mb4_0900_ai_ci');
const escapeLike = (text) => `%${text.replace(/[!%_]/g, '!$&')}%`;

/**
 * @param {{ table: string, columns: Record<string, string> }} mapping campo do núcleo → coluna do banco (lista permitida)
 */
export function createGridSql({ table, columns }) {
  const column = (field) => {
    if (!Object.hasOwn(columns, field)) {
      throw new Error(`Campo de grid sem coluna mapeada: ${field}`); // erro de programação: o núcleo só envia campos do catálogo
    }

    return Prisma.raw(`\`${columns[field]}\``);
  };
  const from = Prisma.raw(`\`${table}\``);

  function where({ search, filters }) {
    const parts = filters.map((filter) => {
      if (filter.type === 'text') return Prisma.sql`${column(filter.field)} ${AI_CI} LIKE ${escapeLike(filter.value)} ESCAPE '!'`;
      if (filter.type === 'list') return Prisma.sql`${column(filter.field)} IN (${Prisma.join(filter.values)})`;
      const bounds = [];
      if (filter.from) bounds.push(Prisma.sql`${column(filter.field)} >= ${filter.from}`);
      if (filter.to) bounds.push(Prisma.sql`${column(filter.field)} <= ${filter.to}`);
      return Prisma.join(bounds, ' AND ');
    });
    if (search) {
      const term = escapeLike(search.term);
      const any = search.fields.map((field) => Prisma.sql`${column(field)} ${AI_CI} LIKE ${term} ESCAPE '!'`);
      parts.push(Prisma.sql`(${Prisma.join(any, ' OR ')})`);
    }

    return parts.length === 0 ? Prisma.empty : Prisma.sql`WHERE ${Prisma.join(parts, ' AND ')}`;
  }

  return Object.freeze({
    count: (query) => Prisma.sql`SELECT COUNT(*) AS total FROM ${from} ${where(query)}`,

    page({ fields, sort, search, filters, offset, limit }) {
      const select = Prisma.join([
        Prisma.raw('`id`'),
        ...fields.map((field) => Prisma.sql`${column(field)} AS ${Prisma.raw(`\`${field}\``)}`),
      ]);
      const direction = Prisma.raw(sort.direction === 'desc' ? 'DESC' : 'ASC');
      const orderBy =
        sort.type === 'text' ? Prisma.sql`${column(sort.field)} ${AI_CI} ${direction}` : Prisma.sql`${column(sort.field)} ${direction}`;
      return Prisma.sql`SELECT ${select} FROM ${from} ${where({ search, filters })} ORDER BY ${orderBy}, \`id\` ASC LIMIT ${limit} OFFSET ${offset}`;
    },
  });
}
