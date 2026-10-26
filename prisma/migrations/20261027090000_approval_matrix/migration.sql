-- 1.1-C4 parte 4 (9.1; 45 passo 5): matriz de aprovadores. Comparação exata (utf8mb4_0900_bin).
-- CreateTable
CREATE TABLE `approval_matrix_rows` (
    `id` VARCHAR(36) NOT NULL,
    `process` VARCHAR(64) NOT NULL,
    `scope_key` VARCHAR(200) NOT NULL,
    `data` JSON NOT NULL,
    `version` INTEGER NOT NULL,

    UNIQUE INDEX `approval_matrix_rows_process_scope_key_key`(`process`, `scope_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
