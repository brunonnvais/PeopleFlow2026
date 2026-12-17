-- AO-2 DECIDIDA (Bruno, 16/12/2026, NSI-12): "Leitura do RHiD" — RH e DP veem; "Ler agora" (criar) só o DP (dono do ponto, AM-7).
-- Num banco JÁ EXISTENTE, nos grupos oficiais RH e DP (pela identidade técnica, system_key). Em banco novo não faz nada: o seed
-- inicial dá as mesmas permissões. É o mesmo conteúdo de src/server/core/access/seed.js (o teste MIG-RHID-TC-001 confere).
-- Só acrescenta (INSERT IGNORE); pessoas e outros grupos não mudam.

INSERT IGNORE INTO `profile_grants` (`profile_id`, `module`, `action`)
SELECT p.`id`, g.`module`, g.`action`
FROM (
  SELECT 'system:rh' AS sk, 'rhid-reading' AS module, 'view' AS action
  UNION ALL SELECT 'system:dp', 'rhid-reading', 'view'
  UNION ALL SELECT 'system:dp', 'rhid-reading', 'create'
) g
JOIN `profiles` p ON p.`system_key` = g.sk;
