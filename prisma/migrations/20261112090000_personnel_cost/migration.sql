-- 1.2-esocial-custo (AA-18): custo de pessoal pelo eSocial. O XML não é guardado; valores individuais mascarados (AA-17) ou
-- cifrados (sealed); totais reais por empresa à parte (cost_imports.totals). Rubricas e de/para sem dado pessoal.
CREATE TABLE `cost_imports` (
  `id` VARCHAR(36) NOT NULL,
  `source` VARCHAR(32) NOT NULL DEFAULT 'esocial',
  `competence` CHAR(7) NOT NULL,
  `status` VARCHAR(16) NOT NULL,
  `packages` JSON NOT NULL,
  `summary` JSON NOT NULL,
  `totals` JSON NOT NULL,
  `masked` BOOLEAN NOT NULL,
  `imported_by` VARCHAR(36) NOT NULL,
  `imported_by_login` VARCHAR(100) NULL,
  `imported_at` DATETIME(3) NOT NULL,
  `approval_request_id` VARCHAR(36) NULL,
  `approved_by_login` VARCHAR(300) NULL,
  `approved_at` DATETIME(3) NULL,
  `version` INTEGER NOT NULL,
  INDEX `cost_imports_competence_source_status_idx`(`competence`, `source`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `cost_rows` (
  `id` VARCHAR(36) NOT NULL,
  `import_id` VARCHAR(36) NOT NULL,
  `competence` CHAR(7) NOT NULL,
  `employer` VARCHAR(20) NOT NULL,
  `company_code` VARCHAR(20) NULL,
  `cpf` CHAR(11) NOT NULL,
  `registration` VARCHAR(30) NULL,
  `esocial_registration` VARCHAR(40) NULL,
  `in_registry` BOOLEAN NOT NULL,
  `collaborator_id` VARCHAR(36) NULL,
  `name` VARCHAR(200) NULL,
  `department` VARCHAR(200) NULL,
  `cost_center` VARCHAR(200) NULL,
  `job_function` VARCHAR(200) NULL,
  `amounts` JSON NULL,
  `sealed` TEXT NULL,
  `extra` JSON NULL,
  INDEX `cost_rows_import_id_idx`(`import_id`),
  INDEX `cost_rows_competence_idx`(`competence`),
  PRIMARY KEY (`id`),
  CONSTRAINT `cost_rows_import_id_fkey` FOREIGN KEY (`import_id`) REFERENCES `cost_imports`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `cost_rubrics` (
  `key` VARCHAR(80) NOT NULL,
  `employer` VARCHAR(20) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `rubric_table` VARCHAR(8) NULL,
  `description` VARCHAR(100) NULL,
  `nature` VARCHAR(4) NULL,
  `type` VARCHAR(1) NULL,
  `cp_incidence` VARCHAR(2) NULL,
  `fgts_incidence` VARCHAR(2) NULL,
  `source` VARCHAR(32) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `cost_rubric_overrides` (
  `key` VARCHAR(80) NOT NULL,
  `cost_class` VARCHAR(20) NOT NULL,
  `version` INTEGER NOT NULL,
  PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
