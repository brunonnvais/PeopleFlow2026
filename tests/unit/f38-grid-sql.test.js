// F38 — SQL da consulta de grid: identificadores só do mapa fixo; valores do usuário sempre como parâmetros (nunca no texto).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGridSql } from '../../src/server/adapters/prisma/prisma-grid-sql.js';

const gridSql = createGridSql({
  table: 'collaborators',
  columns: { registration: 'registration', status: 'status', admissionDate: 'admission_date' },
});
const query = {
  fields: ['registration', 'status'],
  sort: { field: 'registration', type: 'text', direction: 'desc' },
  search: { term: "x' OR 1=1 --", fields: ['registration'] },
  filters: [
    { field: 'status', type: 'list', values: ['active', "'; DROP TABLE collaborators; --"] },
    { field: 'admissionDate', type: 'date', from: '2024-01-01', to: null },
  ],
  offset: 0,
  limit: 25,
};

test('F38-TC-020 campo fora do mapa é recusado (erro de programação), nunca vira identificador', () => {
  assert.throws(() => gridSql.page({ ...query, fields: ['registration', 'salary'] }), /sem coluna mapeada/);
  assert.throws(() => gridSql.page({ ...query, sort: { field: 'id; DROP', type: 'text', direction: 'asc' } }), /sem coluna mapeada/);
});

test('F38-TC-021 texto digitado vai como parâmetro, com escape do LIKE; o SQL só tem placeholders', () => {
  const statement = gridSql.page(query);
  assert.ok(!statement.sql.includes('OR 1=1') && !statement.sql.includes('DROP'));
  assert.deepEqual(statement.values, ['active', "'; DROP TABLE collaborators; --", '2024-01-01', "%x' OR 1=1 --%", 25, 0]);
  assert.match(statement.sql, /COLLATE utf8mb4_0900_ai_ci LIKE \? ESCAPE '!'/);
  assert.match(
    statement.sql,
    /ORDER BY \(NULLIF\(`registration`, ''\) IS NULL\) ASC, NULLIF\(`registration`, ''\) COLLATE utf8mb4_0900_ai_ci DESC, `id` ASC LIMIT \? OFFSET \?$/,
  ); // vazio sempre no fim (QA do b2)
  assert.match(
    gridSql.page({ ...query, sort: { field: 'admissionDate', type: 'date', direction: 'asc' } }).sql,
    /ORDER BY \(`admission_date` IS NULL\) ASC, `admission_date` ASC, `id` ASC/,
  );
  const escaped = gridSql.count({ search: null, filters: [{ field: 'registration', type: 'text', value: '5!0%_' }] });
  assert.deepEqual(escaped.values, ['%5!!0!%!_%']);
});
