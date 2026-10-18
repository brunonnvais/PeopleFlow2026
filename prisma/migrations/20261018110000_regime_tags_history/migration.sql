-- QA da entrega B (ajuste 6): as etiquetas de regime criadas pela migração do vínculo (20261018100000) não tinham linha na
-- trilha, e o histórico dizia "Nenhuma alteração registrada". Uma linha de cadastro por etiqueta SEM nenhuma linha na trilha,
-- com a data em que aquela migração rodou. A trilha só recebe inclusão (os triggers recusam UPDATE e DELETE).
-- Itens do seed de desenvolvimento/teste também caem aqui (dados fictícios, sem trilha).
INSERT INTO `audit_entries`
    (`id`, `occurred_at`, `actor_user_id`, `operation`, `entity_type`, `entity_id`, `before`, `after`, `sensitive_fields`, `correlation_id`, `context`)
SELECT
    UUID(),
    COALESCE((SELECT MAX(`finished_at`) FROM `_prisma_migrations` WHERE `migration_name` = '20261018100000_collaborator_regime'), NOW(3)),
    'sistema-migracao',
    'create',
    'hr-record',
    `h`.`id`,
    NULL,
    JSON_OBJECT('register', 'regime-tags', 'name', `h`.`name`, 'active', IF(`h`.`active`, CAST('true' AS JSON), CAST('false' AS JSON))),
    JSON_ARRAY(),
    CONCAT('migracao-vinculo-', `h`.`id`),
    JSON_OBJECT('actorLogin', 'migração do vínculo (1.1-B)', 'origin', 'regime-migration')
FROM `hr_records` AS `h`
WHERE `h`.`register` = 'regime-tags'
  AND NOT EXISTS (
      SELECT 1 FROM `audit_entries` AS `a`
      WHERE `a`.`entity_type` = 'hr-record' AND `a`.`entity_id` = `h`.`id` COLLATE utf8mb4_unicode_ci
  );
