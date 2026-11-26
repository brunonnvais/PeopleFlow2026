-- AK-4 (Bruno, 26/11): tabelas da leitura do P2P (API v1, D27). Só o evento de acesso (P4): sem imagem facial, modelo ou vetor
-- biométrico, sem CPF, sem nome e sem placa. A ligação com o cadastro (collaborator_id) fica para depois do aceite da Onda 1
-- (AK-5). Nada é lido da API real antes de o encarregado aprovar o tratamento pela tela (AK-6).
CREATE TABLE `p2p_access_points` (
  `access_point_id` VARCHAR(64) NOT NULL,
  `unit_id` VARCHAR(20) NOT NULL,
  `code` VARCHAR(200) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `direction` VARCHAR(8) NOT NULL,
  `passage` VARCHAR(12) NOT NULL,
  `synced_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`access_point_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `p2p_access_events` (
  `event_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(10) NOT NULL,
  `occurred_at` DATETIME(3) NOT NULL,
  `p2p_person_id` VARCHAR(40) NULL,
  `external_employee_id` VARCHAR(30) NULL,
  `unit_id` VARCHAR(20) NOT NULL,
  `local` VARCHAR(100) NULL,
  `access_point_id` VARCHAR(64) NULL,
  `direction` VARCHAR(8) NOT NULL,
  `result` VARCHAR(8) NOT NULL,
  `passage` VARCHAR(12) NOT NULL,
  `collaborator_id` VARCHAR(36) NULL,
  `link_status` VARCHAR(12) NOT NULL DEFAULT 'pending',
  `read_run_id` VARCHAR(36) NOT NULL,
  `received_at` DATETIME(3) NOT NULL,
  INDEX `p2p_access_events_occurred_at_idx`(`occurred_at`),
  INDEX `p2p_access_events_external_employee_id_idx`(`external_employee_id`),
  INDEX `p2p_access_events_link_status_idx`(`link_status`),
  INDEX `p2p_access_events_collaborator_id_idx`(`collaborator_id`),
  PRIMARY KEY (`event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE `p2p_read_runs` (
  `id` VARCHAR(36) NOT NULL,
  `source` VARCHAR(16) NOT NULL,
  `trigger` VARCHAR(16) NOT NULL,
  `window_from` DATETIME(3) NOT NULL,
  `window_to` DATETIME(3) NOT NULL,
  `started_at` DATETIME(3) NOT NULL,
  `finished_at` DATETIME(3) NULL,
  `status` VARCHAR(16) NOT NULL,
  `counts` JSON NOT NULL,
  `errors` JSON NOT NULL,
  `message` VARCHAR(500) NULL,
  INDEX `p2p_read_runs_started_at_idx`(`started_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
