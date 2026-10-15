-- b1 (D10, D51; v2.4 6.9): fila de aprovação. Toda alteração vira pedido; o dado só muda quando o pedido é aprovado.
-- pending_lock: igual a lock_key enquanto o pedido está pendente, NULL depois. O índice único garante UMA pendência por
-- registro (P-92); comparação sem diferenciar maiúsculas (as_ci), como a chave funcional do colaborador.
-- cost_center_managers (P-89): gestor de cada centro de custo, provisório até o organograma (6.1, entrega 1.1).
-- Comparação exata nas demais colunas (utf8mb4_0900_bin), como nas outras tabelas.
-- CreateTable
CREATE TABLE `approval_requests` (
    `id` VARCHAR(36) NOT NULL,
    `module` VARCHAR(64) NOT NULL,
    `entity_type` VARCHAR(64) NOT NULL,
    `entity_id` VARCHAR(128) NULL,
    `operation` VARCHAR(16) NOT NULL,
    `lock_key` VARCHAR(300) NOT NULL,
    `pending_lock` VARCHAR(300) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci NULL,
    `label` VARCHAR(300) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `requested_by` VARCHAR(36) NOT NULL,
    `requested_by_login` VARCHAR(100) NULL,
    `requested_at` DATETIME(3) NOT NULL,
    `decided_at` DATETIME(3) NULL,
    `reason` VARCHAR(500) NULL,
    `correlation_id` VARCHAR(64) NOT NULL,
    `version` INTEGER NOT NULL,
    `payload` JSON NOT NULL,

    UNIQUE INDEX `approval_requests_pending_lock_key`(`pending_lock`),
    INDEX `approval_requests_status_idx`(`status`),
    INDEX `approval_requests_requested_by_idx`(`requested_by`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

-- CreateTable
CREATE TABLE `cost_center_managers` (
    `cost_center_key` VARCHAR(200) NOT NULL,
    `cost_center` VARCHAR(200) NOT NULL,
    `user_id` VARCHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,

    PRIMARY KEY (`cost_center_key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

