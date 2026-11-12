-- 1.2-esocial-custo (D55): a matrícula como veio no eSocial, atributo da linha (a ligação com o cadastro é CPF + empresa).
-- Migração própria: a 20261112090000 já tinha sido aplicada (banco de teste do E2E) e migração aplicada não se edita.
ALTER TABLE `cost_rows` ADD COLUMN `esocial_registration` VARCHAR(40) NULL AFTER `registration`;
