import type { DbExecutor } from '../db'

/** Also versions project and service links stored in invoice line JSON. */
export function applyMigration022(tx: DbExecutor) {
  tx.execute(`ALTER TABLE payments ADD COLUMN bonus_amount INTEGER CHECK (
    bonus_amount IS NULL OR (typeof(bonus_amount) = 'integer' AND status = 'Received' AND (bonus_amount = 0 OR
      (amount > 0 AND bonus_amount BETWEEN 0 AND amount) OR (amount < 0 AND bonus_amount BETWEEN amount AND 0)))
  )`)
  tx.execute(`CREATE TRIGGER trg_payments_bonus_immutable BEFORE UPDATE OF bonus_amount ON payments
    WHEN OLD.status = 'Received' AND NEW.bonus_amount IS NOT OLD.bonus_amount
    BEGIN SELECT RAISE(ABORT, 'Received payments are immutable.'); END`)
}
