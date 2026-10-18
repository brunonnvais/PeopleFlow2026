-- 1.1-B (46): o regime de contratação do colaborador passa a vir SÓ do cadastro de etiquetas do RH ("sem segunda fonte").
-- O texto livre "vínculo" (P-60) sai. NULL = CLT, o padrão, sem etiqueta ([DEF]). [DECISÃO TÉCNICA] B-d:
-- "CLT" (qualquer grafia) → NULL; outro valor → etiqueta criada com o mesmo nome. Hoje só há dados fictícios.
-- A lista (F38) lê o nome do regime pela visão collaborators_list (filtra e ordena no banco). A visão tem as colunas da
-- tabela NO MOMENTO da criação: migração futura que mudar colunas de collaborators precisa recriar a visão.

-- AlterTable
ALTER TABLE `collaborators` ADD COLUMN `regime_tag_id` VARCHAR(36) NULL;

-- Etiquetas a partir dos vínculos já gravados (exceto CLT e vazio), sem repetir uma que já exista.
INSERT INTO `hr_records` (`id`, `register`, `name`, `unique_key`, `active`, `data`, `version`)
SELECT UUID(), 'regime-tags', LEFT(`t`.`name`, 100), UPPER(LEFT(`t`.`name`, 100)), true, JSON_OBJECT(), 1
FROM (
    SELECT MIN(TRIM(`employment_type`)) AS `name`
    FROM `collaborators`
    WHERE UPPER(TRIM(`employment_type`)) <> 'CLT' AND TRIM(`employment_type`) <> ''
    GROUP BY UPPER(LEFT(TRIM(`employment_type`), 100))
) AS `t`
WHERE NOT EXISTS (
    SELECT 1 FROM `hr_records` AS `h`
    WHERE `h`.`register` = 'regime-tags' AND `h`.`unique_key` = UPPER(LEFT(`t`.`name`, 100))
);

-- Cada colaborador aponta para a etiqueta do seu vínculo (CLT fica NULL).
UPDATE `collaborators` AS `c`
JOIN `hr_records` AS `h` ON `h`.`register` = 'regime-tags' AND `h`.`unique_key` = UPPER(LEFT(TRIM(`c`.`employment_type`), 100))
SET `c`.`regime_tag_id` = `h`.`id`;

-- AlterTable
ALTER TABLE `collaborators` DROP COLUMN `employment_type`;

-- CreateIndex
CREATE INDEX `collaborators_regime_tag_id_idx` ON `collaborators`(`regime_tag_id`);

-- CreateView: a lista de colaboradores com o nome do regime (CLT quando sem etiqueta).
CREATE VIEW `collaborators_list` AS
SELECT `c`.*, COALESCE(`h`.`name`, 'CLT') AS `regime_name`
FROM `collaborators` AS `c`
LEFT JOIN `hr_records` AS `h` ON `h`.`id` = `c`.`regime_tag_id`;
