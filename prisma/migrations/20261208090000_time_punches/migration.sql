-- Onda 2 / B2 (05; D28): arquivos de ponto da Portaria 671 (AFD/AEJ) e as marcações importadas. Só acréscimo: nenhuma tabela
-- existente muda. Sem colunas de nome, foto, biometria ou motivo em texto (P4). Dado real só depois do registro LGPD (P-151).
CREATE TABLE `time_punch_files` (
  `id` VARCHAR(36) NOT NULL,
  `fingerprint` CHAR(64) NOT NULL,
  `kind` VARCHAR(8) NOT NULL,
  `origin` VARCHAR(32) NOT NULL,
  `company_code` VARCHAR(20) NOT NULL,
  `content` LONGTEXT NOT NULL,
  `staged_by` VARCHAR(36) NOT NULL,
  `staged_at` DATETIME(3) NOT NULL,
  `status` VARCHAR(16) NOT NULL,
  `imported_at` DATETIME(3) NULL,
  `totals` JSON NULL,
  INDEX `time_punch_files_fingerprint_idx`(`fingerprint`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `time_punches` (
  `key` CHAR(64) NOT NULL,
  `source_kind` VARCHAR(8) NOT NULL,
  `rep_number` VARCHAR(30) NOT NULL,
  `nsr` INTEGER NULL,
  `occurred_at` DATETIME(3) NOT NULL,
  `cpf` CHAR(11) NOT NULL,
  `company_code` VARCHAR(20) NOT NULL,
  `collaborator_id` VARCHAR(36) NULL,
  `link_status` VARCHAR(16) NOT NULL,
  `mark_kind` CHAR(1) NULL,
  `mark_source` CHAR(1) NULL,
  `collector` CHAR(2) NULL,
  `online` BOOLEAN NULL,
  `file_id` VARCHAR(36) NOT NULL,
  `imported_at` DATETIME(3) NOT NULL,
  INDEX `time_punches_collaborator_id_occurred_at_idx`(`collaborator_id`, `occurred_at`),
  INDEX `time_punches_company_code_cpf_idx`(`company_code`, `cpf`),
  INDEX `time_punches_file_id_idx`(`file_id`),
  PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
