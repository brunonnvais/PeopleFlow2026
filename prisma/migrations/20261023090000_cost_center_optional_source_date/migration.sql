-- 1.1-B2 (D26 respondida, 22/10): o Vértice pode mandar centro de custo sem data de alteração (só na lista completa).
-- AlterTable
ALTER TABLE `cost_centers` MODIFY `source_updated_at` DATETIME(3) NULL;
