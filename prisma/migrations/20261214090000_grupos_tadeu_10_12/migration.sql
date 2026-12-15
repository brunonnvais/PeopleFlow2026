-- Grupos e permissões das decisões do Tadeu de 10/12 (com os ajustes do Bruno de 11/12 e 14/12) num banco JÁ EXISTENTE
-- (CT101, 1.3.0). Em banco novo (sem o grupo ADMIN oficial) não faz nada: quem cria os grupos é o seed inicial, que só roda
-- em banco sem grupos. É o mesmo conteúdo de src/server/core/access/seed.js (o teste MIG-TC-001 confere).
--
-- * Cria, SEM MEMBROS, os grupos "Visualiza salário", "Segurança" e "Gestão de pessoas — Tadeu e AAV". Se já houver grupo com o
--   mesmo código ou nome (criado pela tela), não cria nem falha: o roteiro manda conferir na tela Grupos.
-- * Dá as permissões novas (só acrescenta; INSERT IGNORE).
-- * Tira "Salário da minha equipe × ver" do grupo GESTOR (AG-6): o GESTOR DEIXA DE VER O SALÁRIO DA EQUIPE até a pessoa ser
--   incluída em "Visualiza salário" pela tela Grupos (pedido e aprovação, acesso sensível).
-- Pessoas nunca entram nos grupos por aqui: só pela tela, com dupla checagem (D10).

INSERT INTO `profiles` (`id`, `system_key`, `code`, `name`, `active`, `version`)
SELECT UUID(), 'system:visualiza-salario', 'VISUALIZA_SALARIO', 'Visualiza salário', true, 1 FROM DUAL
WHERE EXISTS (SELECT 1 FROM `profiles` WHERE `system_key` = 'system:admin')
  AND NOT EXISTS (
    SELECT 1 FROM `profiles`
    WHERE `system_key` = 'system:visualiza-salario' OR `code` = 'VISUALIZA_SALARIO' OR `name` = 'Visualiza salário'
  );

INSERT INTO `profiles` (`id`, `system_key`, `code`, `name`, `active`, `version`)
SELECT UUID(), 'system:seguranca', 'SEGURANCA', 'Segurança', true, 1 FROM DUAL
WHERE EXISTS (SELECT 1 FROM `profiles` WHERE `system_key` = 'system:admin')
  AND NOT EXISTS (
    SELECT 1 FROM `profiles` WHERE `system_key` = 'system:seguranca' OR `code` = 'SEGURANCA' OR `name` = 'Segurança'
  );

INSERT INTO `profiles` (`id`, `system_key`, `code`, `name`, `active`, `version`)
SELECT UUID(), 'system:gestao-pessoas', 'GESTAO_PESSOAS', 'Gestão de pessoas — Tadeu e AAV', true, 1 FROM DUAL
WHERE EXISTS (SELECT 1 FROM `profiles` WHERE `system_key` = 'system:admin')
  AND NOT EXISTS (
    SELECT 1 FROM `profiles`
    WHERE `system_key` = 'system:gestao-pessoas' OR `code` = 'GESTAO_PESSOAS' OR `name` = 'Gestão de pessoas — Tadeu e AAV'
  );

INSERT IGNORE INTO `profile_grants` (`profile_id`, `module`, `action`)
SELECT p.`id`, g.`module`, g.`action`
FROM (
  -- AG-6 (Tadeu, 16/11 e 10/12): salário da equipe pelo grupo próprio; alcance (P-153) [A CONFIRMAR COM O TADEU]
  SELECT 'system:visualiza-salario' AS sk, 'salary-team' AS module, 'view' AS action
  -- P-151 / ON2-9 (Tadeu, 10/12): ponto e ausências — RH, DP e Gestão de pessoas, todos; o gestor, o próprio departamento
  UNION ALL SELECT 'system:rh', 'time-records', 'view'
  UNION ALL SELECT 'system:rh', 'absences', 'view'
  UNION ALL SELECT 'system:dp', 'time-records', 'view'
  UNION ALL SELECT 'system:dp', 'absences', 'view'
  UNION ALL SELECT 'system:gestao-pessoas', 'time-records', 'view'
  UNION ALL SELECT 'system:gestao-pessoas', 'absences', 'view'
  UNION ALL SELECT 'system:gestor', 'time-records-team', 'view'
  UNION ALL SELECT 'system:gestor', 'absences-team', 'view'
  -- ON2-9 (Tadeu, 10/12) [A CONFIRMAR COM O TADEU]: CID e anexo do atestado, só RH e DP
  UNION ALL SELECT 'system:rh', 'absence-medical', 'view'
  UNION ALL SELECT 'system:dp', 'absence-medical', 'view'
  -- ON3-4 (Tadeu, 10/12): "Presentes agora" — RH, DP, Gestão de pessoas e Segurança veem e exportam (com auditoria)
  UNION ALL SELECT 'system:rh', 'presence-now', 'view'
  UNION ALL SELECT 'system:rh', 'presence-now', 'export'
  UNION ALL SELECT 'system:dp', 'presence-now', 'view'
  UNION ALL SELECT 'system:dp', 'presence-now', 'export'
  UNION ALL SELECT 'system:gestao-pessoas', 'presence-now', 'view'
  UNION ALL SELECT 'system:gestao-pessoas', 'presence-now', 'export'
  UNION ALL SELECT 'system:seguranca', 'presence-now', 'view'
  UNION ALL SELECT 'system:seguranca', 'presence-now', 'export'
  -- Bruno, 11/12: "Dispensado de registro de ponto", editável só por RH e DP
  UNION ALL SELECT 'system:rh', 'time-clock-exemption', 'edit'
  UNION ALL SELECT 'system:dp', 'time-clock-exemption', 'edit'
) g
JOIN `profiles` p ON p.`system_key` = g.sk;

DELETE g FROM `profile_grants` g
JOIN `profiles` p ON p.`id` = g.`profile_id`
WHERE p.`system_key` = 'system:gestor' AND g.`module` = 'salary-team' AND g.`action` = 'view';
