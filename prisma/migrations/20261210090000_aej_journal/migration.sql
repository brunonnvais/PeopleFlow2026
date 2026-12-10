-- P-150 (Bruno, 10/12): a jornada e as faltas vêm do próprio AEJ. Só acréscimo; nenhuma tabela existente muda.
-- time_journal_days: o horário contratual (registro 04) de cada pessoa em cada dia, pela marcação da primeira entrada (05).
-- time_aej_absences: o registro 07 como veio (1 DSR, 2 falta não justificada, 3 banco de horas, 4 folga de feriado).
-- Sem nome nem motivo em texto (P4). A chave é sha256 de empresa + CPF + dia (+ código): reimportar não duplica.
CREATE TABLE `time_journal_days` (
  `key` CHAR(64) NOT NULL,
  `company_code` VARCHAR(20) NOT NULL,
  `cpf` CHAR(11) NOT NULL,
  `collaborator_id` VARCHAR(36) NULL,
  `date` CHAR(10) NOT NULL,
  `schedule_code` VARCHAR(30) NOT NULL,
  `duration_minutes` INTEGER NOT NULL,
  `pairs` JSON NOT NULL,
  `file_id` VARCHAR(36) NOT NULL,
  `imported_at` DATETIME(3) NOT NULL,
  INDEX `time_journal_days_collaborator_id_date_idx`(`collaborator_id`, `date`),
  INDEX `time_journal_days_company_code_cpf_idx`(`company_code`, `cpf`),
  PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `time_aej_absences` (
  `key` CHAR(64) NOT NULL,
  `company_code` VARCHAR(20) NOT NULL,
  `cpf` CHAR(11) NOT NULL,
  `collaborator_id` VARCHAR(36) NULL,
  `date` CHAR(10) NOT NULL,
  `code` CHAR(1) NOT NULL,
  `minutes` INTEGER NULL,
  `bank_move` CHAR(1) NULL,
  `file_id` VARCHAR(36) NOT NULL,
  `imported_at` DATETIME(3) NOT NULL,
  INDEX `time_aej_absences_collaborator_id_date_idx`(`collaborator_id`, `date`),
  INDEX `time_aej_absences_company_code_cpf_idx`(`company_code`, `cpf`),
  PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
