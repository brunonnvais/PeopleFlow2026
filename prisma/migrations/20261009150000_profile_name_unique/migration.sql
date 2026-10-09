-- F35: o NOME do perfil passa a ser único SEM diferenciar maiúsculas e minúsculas (decisão do Bruno no plano do F35,
-- 09/10/2026 — mesma lição da matrícula). Acentos continuam diferenciados (as_ci). Espaços nas pontas já são removidos
-- pelo núcleo antes de gravar. A garantia é do banco: índice único com a collation da coluna.
--
-- Duplicatas já gravadas (até aqui só existem os perfis do seed, com nomes distintos): a primeira de cada grupo (menor id)
-- mantém o nome; as demais recebem o sufixo " (duplicado <id>)" no nome. Nada é apagado.
UPDATE `profiles` AS p
JOIN (
    SELECT `id`
    FROM (
        SELECT `id`,
               ROW_NUMBER() OVER (PARTITION BY `name` COLLATE utf8mb4_0900_as_ci ORDER BY `id`) AS `position`
        FROM `profiles`
    ) AS ranked
    WHERE ranked.`position` > 1
) AS duplicates ON duplicates.`id` = p.`id`
SET p.`name` = LEFT(CONCAT(p.`name`, ' (duplicado ', p.`id`, ')'), 200);

ALTER TABLE `profiles`
    MODIFY `name` VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci NOT NULL;

CREATE UNIQUE INDEX `profiles_name_key` ON `profiles`(`name`);
