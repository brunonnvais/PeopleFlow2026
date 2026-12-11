-- Ponto (Bruno, 11/12): "Dispensado de registro de ponto" (sim/não) no cadastro do colaborador. Só acréscimo: todos começam
-- como "não" (ninguém é marcado pela migração). Muda só pela tela, com "Dispensa de registro de ponto × editar" (RH e DP),
-- pedido e aprovação (D10) e trilha. A visão collaborators_list não o inclui.
ALTER TABLE `collaborators` ADD COLUMN `time_clock_exempt` BOOLEAN NOT NULL DEFAULT false;
