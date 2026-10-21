-- W-6 (Bruno, 21/10): coluna "Nível" na lista de colaboradores (busca, filtro e CSV). A visão é recriada: o "c.*" da visão
-- foi fixado na criação (MySQL) e não inclui a coluna level, criada depois. level_label = o texto da tela ("Sem nível" vazio).
CREATE OR REPLACE VIEW `collaborators_list` AS
SELECT `c`.*, COALESCE(`h`.`name`, 'CLT') AS `regime_name`, COALESCE(`c`.`level`, 'Sem nível') AS `level_label`
FROM `collaborators` AS `c`
LEFT JOIN `hr_records` AS `h` ON `h`.`id` = `c`.`regime_tag_id`;
