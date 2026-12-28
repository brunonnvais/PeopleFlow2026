-- NSI-364 (pedido do Tadeu, 28/12/2026; envio de e-mail "igual ao Cadence"): "Situação dos e-mails" — o RH vê que um e-mail
-- não saiu; o ADMIN (TI) também. Num banco JÁ EXISTENTE, nos grupos oficiais RH e ADMIN (pela identidade técnica, system_key).
-- Em banco novo não faz nada: o seed inicial dá as mesmas permissões. É o mesmo conteúdo de src/server/core/access/seed.js (o
-- teste MIG-EMAIL-TC-001 confere). Só acrescenta (INSERT IGNORE); pessoas e outros grupos não mudam.

INSERT IGNORE INTO `profile_grants` (`profile_id`, `module`, `action`)
SELECT p.`id`, g.`module`, g.`action`
FROM (
  SELECT 'system:rh' AS sk, 'email-status' AS module, 'view' AS action
  UNION ALL SELECT 'system:admin', 'email-status', 'view'
) g
JOIN `profiles` p ON p.`system_key` = g.sk;
