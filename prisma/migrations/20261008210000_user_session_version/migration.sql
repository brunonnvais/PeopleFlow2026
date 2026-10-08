-- Versão de sessão por usuário (ADR 0008): o "Sair" incrementa e invalida todos os tokens anteriores do usuário.
-- AlterTable
ALTER TABLE `users` ADD COLUMN `session_version` INTEGER NOT NULL DEFAULT 0;
