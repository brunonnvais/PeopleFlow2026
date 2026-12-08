-- Onda 2 / B2b (05; D28): leitura somente do RHiD (ControlID). Trilha de cada leitura e as justificativas. Só acréscimo.
-- As marcações vão para time_punches (mesma chave do arquivo). Sem colunas de nome, foto, biometria, senha ou token (P4).
CREATE TABLE `rhid_read_runs` (
  `id` VARCHAR(36) NOT NULL,
  `source` VARCHAR(16) NOT NULL,
  `window_from` CHAR(10) NOT NULL,
  `window_to` CHAR(10) NOT NULL,
  `started_at` DATETIME(3) NOT NULL,
  `finished_at` DATETIME(3) NULL,
  `status` VARCHAR(16) NOT NULL,
  `counts` JSON NOT NULL,
  `events` JSON NOT NULL,
  INDEX `rhid_read_runs_started_at_idx`(`started_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `rhid_justifications` (
  `id` VARCHAR(40) NOT NULL,
  `person_id` VARCHAR(40) NOT NULL,
  `type_id` VARCHAR(40) NULL,
  `start_text` VARCHAR(40) NOT NULL,
  `end_text` VARCHAR(40) NULL,
  `approval` VARCHAR(20) NULL,
  `excluded` BOOLEAN NOT NULL,
  `first_seen_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  `run_id` VARCHAR(36) NOT NULL,
  INDEX `rhid_justifications_person_id_idx`(`person_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
