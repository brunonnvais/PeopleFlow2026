-- Organograma provisório (pedido do Tadeu, 26/11): uma linha ("atual") com o documento carregado pela tela e aprovado pela
-- Diretoria, a fonte escolhida e a data da versão. Sem dado de colaborador: o responsável é só texto.
CREATE TABLE `provisional_org_charts` (
  `id` VARCHAR(36) NOT NULL,
  `document` JSON NULL,
  `source` VARCHAR(16) NOT NULL,
  `applied_at` DATETIME(3) NULL,
  `version` INTEGER NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
