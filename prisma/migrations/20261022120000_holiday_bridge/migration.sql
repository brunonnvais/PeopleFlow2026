-- 1.1-C4.2 (45; 6.4): emenda de feriados — campanhas e formulários por gestor. Comparação exata (utf8mb4_0900_bin).
-- CreateTable
CREATE TABLE `holiday_bridge_campaigns` (
    `id` VARCHAR(36) NOT NULL,
    `holiday_id` VARCHAR(36) NOT NULL,
    `scope_key` VARCHAR(100) NOT NULL,
    `opened_at` DATETIME(3) NOT NULL,
    `data` JSON NOT NULL,
    `version` INTEGER NOT NULL,

    UNIQUE INDEX `holiday_bridge_campaigns_holiday_id_scope_key_key`(`holiday_id`, `scope_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

-- CreateTable
CREATE TABLE `holiday_bridge_forms` (
    `id` VARCHAR(36) NOT NULL,
    `campaign_id` VARCHAR(36) NOT NULL,
    `owner_user_id` VARCHAR(36) NULL,
    `status` VARCHAR(16) NOT NULL,
    `data` JSON NOT NULL,
    `version` INTEGER NOT NULL,

    INDEX `holiday_bridge_forms_campaign_id_idx`(`campaign_id`),
    INDEX `holiday_bridge_forms_owner_user_id_idx`(`owner_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
