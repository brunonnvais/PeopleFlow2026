-- 1.1-A6 (Q-T3): salário do colaborador vindo da carga da folha (opcional). Embaralhado nos testes (P-112, variante A);
-- visto só com "Salário × ver" e cada visualização na trilha (P-105). A visão collaborators_list não o inclui.
ALTER TABLE `collaborators` ADD COLUMN `salary` DECIMAL(12, 2) NULL AFTER `status`;
