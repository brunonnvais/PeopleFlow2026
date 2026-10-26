-- 1.1-C4 parte 3 (47; 6.5 PC1; 6.9 A5): procuração temporária de gestor. Comparação exata (utf8mb4_0900_bin).
-- CreateTable
CREATE TABLE `manager_delegations` (
    `id` VARCHAR(36) NOT NULL,
    `manager_user_id` VARCHAR(36) NOT NULL,
    `delegate_user_id` VARCHAR(36) NOT NULL,
    `start_date` CHAR(10) NOT NULL,
    `end_date` CHAR(10) NOT NULL,
    `cancelled` BOOLEAN NOT NULL,
    `data` JSON NOT NULL,
    `version` INTEGER NOT NULL,

    INDEX `manager_delegations_manager_user_id_idx`(`manager_user_id`),
    INDEX `manager_delegations_delegate_user_id_idx`(`delegate_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
