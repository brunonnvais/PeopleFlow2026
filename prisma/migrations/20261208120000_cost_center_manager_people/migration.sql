-- 1.2.10 (Bruno, 07/12): quem é o gestor de cada centro de custo, para o quadro "Gestores" do organograma. Só acréscimo:
-- a tabela cost_center_managers (o USUÁRIO que aprova, A2) não muda. Aqui, a pessoa: a FICHA do colaborador ou, enquanto
-- não há cadastro (PJ, Diretoria), só o NOME provisório — nunca os dois. Trocar o nome pela ficha passa pela fila (P-94).
CREATE TABLE `cost_center_manager_people` (
  `cost_center_key` VARCHAR(200) NOT NULL,
  `cost_center` VARCHAR(200) NOT NULL,
  `collaborator_id` VARCHAR(36) NULL,
  `provisional_name` VARCHAR(200) NULL,
  `version` INTEGER NOT NULL,
  PRIMARY KEY (`cost_center_key`),
  INDEX `cost_center_manager_people_collaborator_id_idx` (`collaborator_id`),
  CONSTRAINT `cost_center_manager_people_one_kind` CHECK ((`collaborator_id` IS NULL) <> (`provisional_name` IS NULL)),
  CONSTRAINT `cost_center_manager_people_collaborator_id_fkey` FOREIGN KEY (`collaborator_id`) REFERENCES `collaborators`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
