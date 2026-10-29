-- 1.1-F2 (AA-13, AA-15): empresa prestadora do colaborador (opcional; a regra "só PJ e Terceiro" fica na aplicação).
ALTER TABLE `collaborators` ADD COLUMN `provider` VARCHAR(200) NULL;
