-- b4: conferência da carga inicial (6.8 C5/C8) guardada na execução do importador, com versão para conferências
-- simultâneas (compare-and-set). Só dados fictícios até o registro LGPD (b7).
ALTER TABLE `import_executions`
    ADD COLUMN `review` JSON NULL,
    ADD COLUMN `version` INTEGER NOT NULL DEFAULT 1;
