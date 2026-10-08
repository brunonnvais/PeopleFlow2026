-- Login próprio do PeopleFlow (F-01): login (único, comparação exata — collation da tabela utf8mb4_0900_bin) e hash da senha.
-- AlterTable
ALTER TABLE `users` ADD COLUMN `login` VARCHAR(100) NULL,
    ADD COLUMN `password_hash` VARCHAR(255) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `users_login_key` ON `users`(`login`);
