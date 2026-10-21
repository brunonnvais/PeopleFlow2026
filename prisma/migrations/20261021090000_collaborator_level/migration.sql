-- 1.1-C2 (Q-T5; T-14): nível do colaborador (Júnior, Pleno, Sênior ou vazio), separado da função (P-115). Alterado pelo fluxo
-- da função (gestor do centro de custo e DP, C2-a); na carga, vem do sufixo da função (M-02, C2-b). A visão
-- collaborators_list não o inclui (a lista não tem a coluna).
ALTER TABLE `collaborators` ADD COLUMN `level` VARCHAR(16) NULL AFTER `job_function`;
