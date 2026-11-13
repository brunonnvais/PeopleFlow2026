-- 1.2.2 (revisão de 07/11, item 1.2; P-62: zeros à esquerda contam) — CONFERÊNCIA SOMENTE LEITURA do cadastro de
-- colaboradores. Não corrige nada. Só números agregados: nenhum nome, CPF, matrícula nem salário sai daqui.
--
-- Como rodar no pacote do TI (pasta do pacote, sem -f):
--   docker compose -p pf-homologacao exec -T mysql sh -c 'MYSQL_PWD="$(cat "$MYSQL_ROOT_PASSWORD_FILE")" mysql -uroot pf_homolog --table --default-character-set=utf8mb4' < conferencia-empresa-matricula.sql
SET SESSION TRANSACTION READ ONLY;
START TRANSACTION READ ONLY;

-- 1) Códigos de empresa do cadastro de colaboradores que NÃO estão em "Empresas do grupo" (comparação sem diferenciar
--    maiúsculas, como a chave CPF + empresa). Código vazio aparece como "(vazio)".
WITH registry AS (
  SELECT UPPER(TRIM(jt.code)) COLLATE utf8mb4_0900_as_cs AS code
  FROM parameter_values p,
    JSON_TABLE(p.value, '$.companies[*]' COLUMNS (code VARCHAR(20) CHARACTER SET utf8mb4 PATH '$.code')) jt
  WHERE p.`key` = 'companies.registry'
)
SELECT
  COALESCE(NULLIF(TRIM(c.company_code), ''), '(vazio)') AS empresa_fora_do_cadastro,
  COUNT(*) AS colaboradores
FROM collaborators c
WHERE c.company_code IS NULL
  OR TRIM(c.company_code) = ''
  OR UPPER(TRIM(c.company_code)) COLLATE utf8mb4_0900_as_cs NOT IN (SELECT code FROM registry)
GROUP BY empresa_fora_do_cadastro
ORDER BY empresa_fora_do_cadastro;

-- 2) Matrículas por empresa e tamanho: tamanhos diferentes dentro da mesma empresa, com só dígitos e sem zero à esquerda,
--    indicam zeros perdidos (ex.: "123" ao lado de "000124"). Só contagens.
SELECT
  COALESCE(NULLIF(TRIM(company_code), ''), '(vazio)') AS empresa,
  CHAR_LENGTH(TRIM(registration)) AS tamanho_da_matricula,
  COUNT(*) AS total,
  SUM(TRIM(registration) REGEXP '^[0-9]+$') AS so_digitos,
  SUM(TRIM(registration) REGEXP '^0') AS comecam_com_zero
FROM collaborators
GROUP BY empresa, tamanho_da_matricula
ORDER BY empresa, tamanho_da_matricula;

-- 3) Resumo: matrículas só com dígitos MAIS CURTAS que a maior matrícula só com dígitos da mesma empresa (candidatas a
--    zeros perdidos).
WITH digits AS (
  SELECT COALESCE(NULLIF(TRIM(company_code), ''), '(vazio)') AS empresa, CHAR_LENGTH(TRIM(registration)) AS tamanho
  FROM collaborators
  WHERE TRIM(registration) REGEXP '^[0-9]+$'
),
longest AS (SELECT empresa, MAX(tamanho) AS maior FROM digits GROUP BY empresa)
SELECT d.empresa, l.maior AS maior_tamanho, SUM(d.tamanho < l.maior) AS mais_curtas_que_a_maior, COUNT(*) AS so_digitos
FROM digits d
JOIN longest l ON l.empresa = d.empresa
GROUP BY d.empresa, l.maior
ORDER BY d.empresa;

COMMIT;
