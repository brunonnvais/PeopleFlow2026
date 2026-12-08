// Limpeza dos colaboradores criados pelos testes E2E (matrícula E2E-...) no banco de TESTE pf_test_e2e (nunca
// Development). Usada no fim dos specs que criam dados, para a lista do F38 (contagens fixas dos 30 do seed) não depender
// da ordem dos arquivos. A trilha de auditoria é append-only e não é apagada.
import mysql from 'mysql2/promise';
import { assertDatabaseMatchesEnvironment } from '../../src/server/db-guard.js';
import { E2E_DATABASE, e2eDatabase } from './e2e-database.js';

export async function deleteE2ECollaborators() {
  assertDatabaseMatchesEnvironment('test', E2E_DATABASE);
  const database = e2eDatabase();
  const connection = await mysql.createConnection({
    host: database.host,
    port: database.port,
    user: database.user,
    password: database.password,
    database: database.name,
  });
  try {
    // b4: as cargas fictícias do npm run import:exemplos (FIC-X-…) também saem; a lista do F38 conta só os 30 do seed.
    // 1.2.10: a pessoa gestora aponta para a ficha (FK RESTRICT) — sai antes dos colaboradores dos testes
    await connection.query('DELETE FROM `cost_center_manager_people`');
    await connection.query("DELETE FROM `collaborators` WHERE `registration` LIKE 'E2E-%' OR `registration` LIKE 'FIC-X-%'");
    await connection.query('DELETE FROM `import_executions`');
    // b1: pedidos dos testes (a fila é do banco de TESTE; o histórico de auditoria continua).
    await connection.query('DELETE FROM `approval_requests`');
    await connection.query('DELETE FROM `cost_center_managers`');
    await connection.query('DELETE FROM `manager_delegations`'); // 1.1-C4 parte 3: procurações dos testes
    await connection.query('DELETE FROM `approval_matrix_rows`'); // 1.1-C4 parte 4: linhas da matriz dos testes
    await connection.query('DELETE FROM `provisional_org_charts`'); // Tadeu (26/11): o organograma provisório dos testes
  } finally {
    await connection.end();
  }
}
