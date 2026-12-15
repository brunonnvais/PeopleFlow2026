-- Onda 2 / B3-B4 (04; 9.1): ausências aprovadas, anexos dos pedidos e saldos de férias. Só acréscimo.
-- Sem nome do arquivo do anexo nem texto livre (atestado pode ser dado de saúde: ON2-9).
CREATE TABLE `absences` (
  `id` VARCHAR(36) NOT NULL,
  `collaborator_id` VARCHAR(36) NOT NULL,
  `type_id` VARCHAR(36) NOT NULL,
  `from_date` CHAR(10) NOT NULL,
  `to_date` CHAR(10) NOT NULL,
  `days` INTEGER NOT NULL,
  `status` VARCHAR(16) NOT NULL,
  `uses_balance` BOOLEAN NOT NULL,
  `attachment_id` VARCHAR(36) NULL,
  `request_id` VARCHAR(36) NULL,
  `requested_by` VARCHAR(36) NOT NULL,
  `approved_at` DATETIME(3) NOT NULL,
  INDEX `absences_collaborator_id_from_date_idx`(`collaborator_id`, `from_date`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `absence_attachments` (
  `id` VARCHAR(36) NOT NULL,
  `media_type` VARCHAR(40) NOT NULL,
  `extension` VARCHAR(8) NOT NULL,
  `size` INTEGER NOT NULL,
  `sha256` CHAR(64) NOT NULL,
  `content` LONGBLOB NOT NULL,
  `uploaded_by` VARCHAR(36) NOT NULL,
  `uploaded_at` DATETIME(3) NOT NULL,
  `absence_id` VARCHAR(36) NULL,
  INDEX `absence_attachments_absence_id_idx`(`absence_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `vacation_balances` (
  `collaborator_id` VARCHAR(36) NOT NULL,
  `days` INTEGER NOT NULL,
  `reference_date` CHAR(10) NOT NULL,
  `load_id` VARCHAR(36) NOT NULL,
  `loaded_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`collaborator_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
