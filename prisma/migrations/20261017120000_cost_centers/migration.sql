-- 1.1-A (03; v2.4 E1–E2.2; 7.1): cópia somente leitura dos centros de custo do ERP (Vértice) e o registro de cada
-- sincronização. Nada é excluído: o inativo fica com status INATIVO. Comparação exata (utf8mb4_0900_bin), como nas outras.
-- CreateTable
CREATE TABLE `cost_centers` (
    `code` VARCHAR(64) NOT NULL,
    `company_code` VARCHAR(20) NOT NULL,
    `company_name` VARCHAR(200) NOT NULL,
    `branch_code` VARCHAR(20) NOT NULL,
    `branch_name` VARCHAR(200) NOT NULL,
    `branch_cnpj` CHAR(14) NOT NULL,
    `location_code` VARCHAR(20) NOT NULL,
    `location_name` VARCHAR(200) NOT NULL,
    `activity_code` VARCHAR(20) NOT NULL,
    `activity_name` VARCHAR(200) NOT NULL,
    `status` VARCHAR(8) NOT NULL,
    `source_updated_at` DATETIME(3) NOT NULL,
    `synced_at` DATETIME(3) NOT NULL,
    `absent_from_source` BOOLEAN NOT NULL DEFAULT false,

    INDEX `cost_centers_source_updated_at_idx`(`source_updated_at`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

-- CreateTable
CREATE TABLE `cost_center_sync_runs` (
    `id` VARCHAR(36) NOT NULL,
    `mode` VARCHAR(16) NOT NULL,
    `trigger` VARCHAR(16) NOT NULL,
    `actor_user_id` VARCHAR(36) NULL,
    `started_at` DATETIME(3) NOT NULL,
    `finished_at` DATETIME(3) NULL,
    `status` VARCHAR(16) NOT NULL,
    `counts` JSON NOT NULL,
    `errors` JSON NOT NULL,
    `message` VARCHAR(500) NULL,

    INDEX `cost_center_sync_runs_started_at_idx`(`started_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
