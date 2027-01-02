import type { DbExecutor } from '../db'

export function applyMigration023(tx: DbExecutor) {
  tx.execute(`ALTER TABLE payments ADD COLUMN extra_payment_note TEXT CHECK (
    extra_payment_note IS NULL OR (length(trim(extra_payment_note)) > 0 AND coalesce(bonus_amount, 0) <> 0)
  )`)
  tx.execute(`CREATE TRIGGER trg_payments_extra_note_immutable BEFORE UPDATE OF extra_payment_note ON payments
    WHEN OLD.status = 'Received' AND NEW.extra_payment_note IS NOT OLD.extra_payment_note
    BEGIN SELECT RAISE(ABORT, 'Received payments are immutable.'); END`)
}
