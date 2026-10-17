-- 1.1-B (36): itens dos cadastros do RH em lista (etiquetas de regime 46, tipos de feriado e feriados 43, tipos de efeito 44).
-- unique_key: o que não pode repetir em cada cadastro (calculado pela aplicação). Comparação exata (utf8mb4_0900_bin).
-- CreateTable
CREATE TABLE `hr_records` (
    `id` VARCHAR(36) NOT NULL,
    `register` VARCHAR(32) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `unique_key` VARCHAR(300) NOT NULL,
    `active` BOOLEAN NOT NULL,
    `data` JSON NOT NULL,
    `version` INTEGER NOT NULL,

    INDEX `hr_records_register_idx`(`register`),
    UNIQUE INDEX `hr_records_register_unique_key_key`(`register`, `unique_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
