-- CreateTable
CREATE TABLE `users` (
    `id` VARCHAR(36) NOT NULL,
    `active` BOOLEAN NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `profiles` (
    `id` VARCHAR(36) NOT NULL,
    `system_key` VARCHAR(64) NULL,
    `code` VARCHAR(30) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `active` BOOLEAN NOT NULL,
    `version` INTEGER NOT NULL,

    UNIQUE INDEX `profiles_system_key_key`(`system_key`),
    UNIQUE INDEX `profiles_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_profiles` (
    `user_id` VARCHAR(36) NOT NULL,
    `profile_id` VARCHAR(36) NOT NULL,

    INDEX `user_profiles_profile_id_idx`(`profile_id`),
    PRIMARY KEY (`user_id`, `profile_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `profile_grants` (
    `profile_id` VARCHAR(36) NOT NULL,
    `module` VARCHAR(64) NOT NULL,
    `action` VARCHAR(16) NOT NULL,

    PRIMARY KEY (`profile_id`, `module`, `action`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_entries` (
    `seq` BIGINT NOT NULL AUTO_INCREMENT,
    `id` VARCHAR(36) NOT NULL,
    `occurred_at` DATETIME(3) NOT NULL,
    `actor_user_id` VARCHAR(36) NOT NULL,
    `operation` VARCHAR(16) NOT NULL,
    `entity_type` VARCHAR(64) NOT NULL,
    `entity_id` VARCHAR(128) NOT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `sensitive_fields` JSON NOT NULL,
    `correlation_id` VARCHAR(64) NOT NULL,
    `context` JSON NOT NULL,

    UNIQUE INDEX `audit_entries_id_key`(`id`),
    INDEX `audit_entries_entity_type_entity_id_idx`(`entity_type`, `entity_id`),
    INDEX `audit_entries_correlation_id_idx`(`correlation_id`),
    PRIMARY KEY (`seq`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `parameter_values` (
    `key` VARCHAR(128) NOT NULL,
    `value` JSON NOT NULL,
    `active` BOOLEAN NOT NULL,
    `version` INTEGER NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `collaborators` (
    `id` VARCHAR(36) NOT NULL,
    `functional_key` VARCHAR(255) NOT NULL,
    `registration` VARCHAR(200) NOT NULL,
    `admission_date` DATE NOT NULL,
    `job_function` VARCHAR(200) NOT NULL,
    `employment_type` VARCHAR(200) NOT NULL,
    `unit` VARCHAR(200) NULL,
    `status` VARCHAR(16) NOT NULL,
    `version` INTEGER NOT NULL,

    UNIQUE INDEX `collaborators_functional_key_key`(`functional_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `import_executions` (
    `id` VARCHAR(36) NOT NULL,
    `layout` VARCHAR(64) NOT NULL,
    `file_name` VARCHAR(255) NOT NULL,
    `origin` VARCHAR(32) NOT NULL,
    `fingerprint` CHAR(64) NOT NULL,
    `created_by` VARCHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `rows` JSON NOT NULL,
    `totals` JSON NOT NULL,
    `committed_at` DATETIME(3) NULL,
    `committed_by` VARCHAR(36) NULL,
    `result` JSON NULL,

    INDEX `import_executions_fingerprint_layout_status_idx`(`fingerprint`, `layout`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `esocial_events` (
    `event_id` VARCHAR(128) NOT NULL,
    `type` VARCHAR(8) NOT NULL,
    `payload` JSON NOT NULL,

    PRIMARY KEY (`event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `user_profiles` ADD CONSTRAINT `user_profiles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_profiles` ADD CONSTRAINT `user_profiles_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `profile_grants` ADD CONSTRAINT `profile_grants_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------------------------------------------
-- Escrito à mão (o Prisma não gera triggers). [DECISÃO TÉCNICA DE SEGURANÇA]
-- F37: trilha de auditoria append-only também no banco — UPDATE e DELETE recusados, inclusive por SQL direto.
CREATE TRIGGER `audit_entries_no_update` BEFORE UPDATE ON `audit_entries` FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_entries e append-only: UPDATE nao permitido';

CREATE TRIGGER `audit_entries_no_delete` BEFORE DELETE ON `audit_entries` FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_entries e append-only: DELETE nao permitido';

-- F35: a identidade técnica (system_key) dos perfis oficiais é imutável depois de gravada.
CREATE TRIGGER `profiles_system_key_immutable` BEFORE UPDATE ON `profiles` FOR EACH ROW
BEGIN
  IF NOT (OLD.`system_key` <=> NEW.`system_key`) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'profiles.system_key e imutavel';
  END IF;
END;
