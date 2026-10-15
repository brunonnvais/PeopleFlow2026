-- b2 (v2.4, 39, 6.8 C2, D55): campos da folha no cadastro do colaborador — CPF (só os 11 dígitos; acesso restrito),
-- código da empresa, nome, centro de custo, departamento e turno. A chave funcional passa a ser CPF + código da empresa
-- (calculada pelo núcleo e gravada em `functional_key`, que já é única e sem diferenciar maiúsculas).
-- As colunas aceitam vazio no banco só por causa dos registros antigos (dados fictícios de desenvolvimento, que o seed
-- completa); a aplicação exige os campos em todo cadastro e edição (P-84). Nada é apagado.
ALTER TABLE `collaborators`
    ADD COLUMN `cpf` CHAR(11) NULL AFTER `functional_key`,
    ADD COLUMN `company_code` VARCHAR(20) NULL AFTER `cpf`,
    ADD COLUMN `name` VARCHAR(200) NULL AFTER `company_code`,
    ADD COLUMN `cost_center` VARCHAR(200) NULL AFTER `employment_type`,
    ADD COLUMN `department` VARCHAR(200) NULL AFTER `cost_center`,
    ADD COLUMN `shift` VARCHAR(200) NULL AFTER `department`;
