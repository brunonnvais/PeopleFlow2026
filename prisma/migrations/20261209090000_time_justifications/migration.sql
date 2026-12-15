-- Onda 2 / B5 (05): justificativas aprovadas das ocorrências do ponto. Só acréscimo; sem texto livre.
CREATE TABLE `time_justifications` (
  `id` VARCHAR(36) NOT NULL,
  `collaborator_id` VARCHAR(36) NOT NULL,
  `date` CHAR(10) NOT NULL,
  `kind` VARCHAR(24) NOT NULL,
  `reason_id` VARCHAR(36) NOT NULL,
  `request_id` VARCHAR(36) NULL,
  `requested_by` VARCHAR(36) NOT NULL,
  `approved_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `time_justifications_collaborator_id_date_kind_key`(`collaborator_id`, `date`, `kind`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
