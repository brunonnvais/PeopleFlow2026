-- F39: a chave funcional do colaborador passa a ser comparada SEM diferenciar maiúsculas e minúsculas (decisão do Bruno
-- no QA de 09/10/2026: "QA-F39-01" e "qa-f39-01" são o mesmo colaborador). Acentos continuam diferenciados (as_ci).
-- Espaços nas pontas já são removidos pelo núcleo antes de gravar. A matrícula exibida (coluna `registration`) não muda.
-- A garantia é do banco: o índice único usa a collation da coluna.
--
-- Duplicatas já gravadas (só dados fictícios de QA até aqui): a primeira de cada grupo (menor id) mantém a chave; as
-- demais recebem o sufixo "#duplicada-<id>" na CHAVE (nada é apagado, a matrícula exibida não muda). Ao editar uma
-- delas, o sistema acusa matrícula repetida e pede correção.
UPDATE `collaborators` AS c
JOIN (
    SELECT `id`
    FROM (
        SELECT `id`,
               ROW_NUMBER() OVER (PARTITION BY `functional_key` COLLATE utf8mb4_0900_as_ci ORDER BY `id`) AS `position`
        FROM `collaborators`
    ) AS ranked
    WHERE ranked.`position` > 1
) AS duplicates ON duplicates.`id` = c.`id`
SET c.`functional_key` = CONCAT(c.`functional_key`, '#duplicada-', c.`id`);

ALTER TABLE `collaborators`
    MODIFY `functional_key` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci NOT NULL;
