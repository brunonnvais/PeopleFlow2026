-- 1.2.2 (revisão de 07/11, item 2.5; P-62 e P-32) — a mesma conferência da carga, SOMENTE LEITURA, sobre a base já
-- carregada: matrícula repetida na mesma empresa com CPFs diferentes (sem diferenciar maiúsculas nem espaços nas pontas).
-- A mesma regra do código: registrationConflicts / registrationKey (src/server/core/collaborators/collaborator.js).
-- Não corrige nada. A parte 1 só devolve contagens (pode ser lida por qualquer pessoa da equipe).
--
-- Como rodar no pacote do TI (pasta do pacote, sem -f):
--   docker compose -p pf-homologacao exec -T mysql sh -c 'MYSQL_PWD="$(cat "$MYSQL_ROOT_PASSWORD_FILE")" mysql -uroot pf_homolog --table --default-character-set=utf8mb4' < conferencia-matricula-repetida.sql
SET SESSION TRANSACTION READ ONLY;
START TRANSACTION READ ONLY;

-- 1) Resumo por empresa: quantos grupos (empresa + matrícula) têm mais de um CPF, e quantos colaboradores estão neles.
WITH grouped AS (
  SELECT
    UPPER(TRIM(company_code)) AS empresa,
    UPPER(TRIM(registration)) AS matricula,
    COUNT(DISTINCT cpf) AS cpfs,
    COUNT(*) AS colaboradores
  FROM collaborators
  GROUP BY empresa, matricula
)
SELECT
  COALESCE(NULLIF(empresa, ''), '(vazio)') AS empresa,
  SUM(cpfs > 1) AS matriculas_com_mais_de_um_cpf,
  SUM(CASE WHEN cpfs > 1 THEN colaboradores ELSE 0 END) AS colaboradores_envolvidos,
  SUM(colaboradores) AS colaboradores_na_empresa
FROM grouped
GROUP BY empresa
ORDER BY empresa;

-- 2) DETALHE PARA O DP (dado real: rode na máquina do 8443 e não copie o resultado para fora da pasta de dados reais nem
--    para nenhuma ferramenta de IA). Tire o comentário para listar empresa e matrícula de cada conflito, com o número de
--    CPFs (sem o CPF nem o nome).
-- SELECT UPPER(TRIM(company_code)) AS empresa, UPPER(TRIM(registration)) AS matricula, COUNT(DISTINCT cpf) AS cpfs
-- FROM collaborators
-- GROUP BY empresa, matricula
-- HAVING cpfs > 1
-- ORDER BY empresa, matricula;

COMMIT;
