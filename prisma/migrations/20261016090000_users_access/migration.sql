-- b5 (v2.4 6.6; D53): usuários com senha provisória (troca obrigatória no 1º acesso), troca a cada 90 dias, histórico das
-- últimas senhas (só hashes), vínculo ao cadastro do colaborador (L8), links de "esqueci a senha" (só o hash do token,
-- uso único) e a caixa de saída de e-mails de desenvolvimento/teste. Comparação exata (utf8mb4_0900_bin), como nas outras.
-- AlterTable
ALTER TABLE `users` ADD COLUMN `collaborator_id` VARCHAR(36) NULL,
    ADD COLUMN `must_change_password` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `password_changed_at` DATETIME(3) NULL,
    ADD COLUMN `password_history` JSON NULL,
    ADD COLUMN `temporary_password_expires_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `token_hash` CHAR(64) NOT NULL,
    `user_id` VARCHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,

    INDEX `password_reset_tokens_user_id_idx`(`user_id`),
    PRIMARY KEY (`token_hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

-- CreateTable
CREATE TABLE `email_outbox` (
    `seq` BIGINT NOT NULL AUTO_INCREMENT,
    `id` VARCHAR(36) NOT NULL,
    `sent_at` DATETIME(3) NOT NULL,
    `to_address` VARCHAR(254) NOT NULL,
    `subject` VARCHAR(200) NOT NULL,
    `body` TEXT NOT NULL,
    `kind` VARCHAR(32) NOT NULL,

    UNIQUE INDEX `email_outbox_id_key`(`id`),
    PRIMARY KEY (`seq`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

-- CreateIndex
CREATE UNIQUE INDEX `users_collaborator_id_key` ON `users`(`collaborator_id`);


-- Usuários que já existem (fictícios de desenvolvimento e teste): a contagem dos 90 dias começa agora (nada é apagado).
UPDATE `users` SET `password_changed_at` = CURRENT_TIMESTAMP(3) WHERE `password_hash` IS NOT NULL AND `password_changed_at` IS NULL;
