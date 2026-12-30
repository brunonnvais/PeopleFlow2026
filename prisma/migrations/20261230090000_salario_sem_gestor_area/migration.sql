-- NSI-360 (decisão do Tadeu, 28/12/2026, definitiva; requisito de LGPD): "GESTOR DE ÁREA NÃO VÊ SALÁRIO. [...] Garanta que a
-- permissão de ver salário não possa sequer ser atribuída ao perfil Gestor de área, por tela ou por banco."
-- Escrito à mão (o Prisma não gera triggers). [DECISÃO TÉCNICA DE SEGURANÇA]
--
-- Permissões de ver salário = os módulos 'salary' (salário de todos), 'salary-team' (salário da equipe) e
-- 'personnel-cost-individual' (verbas e salário de cada pessoa no custo de pessoal), todas as ações. Grupo = o Gestor de área
-- oficial, achado pela identidade técnica (system_key = 'system:gestor-area', imutável por trigger), nunca pelo código ou nome.
-- A mesma lista está em src/server/core/access/forbidden-grants.js (o teste NSI360-TC-005 confere).
--
-- 1) Dado existente: se algum banco tiver hoje essa concessão (o seed nunca a deu; só a tela Grupos poderia ter dado), a própria
--    migração a REMOVE — DELETE só da combinação "permissão de salário × Gestor de área"; nenhuma outra permissão, grupo ou
--    pessoa muda. Como na migração 20261214090000 (salário da equipe tirado do GESTOR), a remoção feita aqui não passa pela trilha
--    da aplicação: fica registrada neste comentário e no registro da NSI-360 em docs/decisoes-em-aberto.md.
-- 2) Daqui em diante, INSERT e UPDATE em profile_grants que resultem nessa combinação são recusados pelo banco (SIGNAL 45000),
--    inclusive por SQL direto. Limite: como os demais triggers (db/README.md), não resiste a quem tem DROP TRIGGER.

DELETE g FROM `profile_grants` g
JOIN `profiles` p ON p.`id` = g.`profile_id`
WHERE p.`system_key` = 'system:gestor-area'
  AND g.`module` IN ('salary', 'salary-team', 'personnel-cost-individual');

CREATE TRIGGER `profile_grants_no_salary_gestor_area_insert` BEFORE INSERT ON `profile_grants` FOR EACH ROW
BEGIN
  IF NEW.`module` IN ('salary', 'salary-team', 'personnel-cost-individual')
     AND EXISTS (SELECT 1 FROM `profiles` WHERE `id` = NEW.`profile_id` AND `system_key` = 'system:gestor-area') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NSI-360: o grupo Gestor de area nao pode receber permissao de ver salario';
  END IF;
END;

CREATE TRIGGER `profile_grants_no_salary_gestor_area_update` BEFORE UPDATE ON `profile_grants` FOR EACH ROW
BEGIN
  IF NEW.`module` IN ('salary', 'salary-team', 'personnel-cost-individual')
     AND EXISTS (SELECT 1 FROM `profiles` WHERE `id` = NEW.`profile_id` AND `system_key` = 'system:gestor-area') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NSI-360: o grupo Gestor de area nao pode receber permissao de ver salario';
  END IF;
END;
