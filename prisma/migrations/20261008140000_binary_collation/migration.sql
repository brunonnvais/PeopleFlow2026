-- [DECISÃO TÉCNICA] Comparação EXATA de texto (maiúsculas, acentos e espaços contam), como nos repositórios em memória.
-- utf8mb4_unicode_ci tratava 'T-0001', 't-0001' e 'T-0001 ' como a mesma chave (chave funcional, código de perfil, Id de evento).
-- utf8mb4_0900_bin (NO PAD): espaço no fim também conta; utf8mb4_bin (PAD SPACE) ainda o ignoraria.
-- As FKs exigem a mesma collation dos dois lados: converte-se tudo com a checagem de FK desligada só nesta sessão.
SET FOREIGN_KEY_CHECKS = 0;
ALTER TABLE `users` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
ALTER TABLE `profiles` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
ALTER TABLE `user_profiles` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
ALTER TABLE `profile_grants` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
ALTER TABLE `audit_entries` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
ALTER TABLE `parameter_values` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
ALTER TABLE `collaborators` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
ALTER TABLE `import_executions` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
ALTER TABLE `esocial_events` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
SET FOREIGN_KEY_CHECKS = 1;
