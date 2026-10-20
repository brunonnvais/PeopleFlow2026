-- 1.1-A7 (D53; U-4): a caixa de saída vira a fila de entrega do e-mail. O e-mail é gravado na transação da alteração e
-- entregue pelo SMTP DEPOIS do commit; tentativas com espera crescente; entregue (ou esgotado), o texto é apagado (a
-- senha provisória e o link não ficam no banco). 'stored' = só caixa de saída (desenvolvimento/teste sem SMTP).
ALTER TABLE `email_outbox`
  ADD COLUMN `status` VARCHAR(16) NOT NULL DEFAULT 'stored',
  ADD COLUMN `attempts` INT NOT NULL DEFAULT 0,
  ADD COLUMN `next_attempt_at` DATETIME(3) NULL,
  ADD COLUMN `delivered_at` DATETIME(3) NULL,
  ADD COLUMN `last_error` VARCHAR(120) NULL;

CREATE INDEX `email_outbox_status_next_attempt_at_idx` ON `email_outbox`(`status`, `next_attempt_at`);
