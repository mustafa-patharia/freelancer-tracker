import type { DbExecutor } from '../db'

/** Cash sits beside banks as an account, and an invoice can take several payments. */
export function applyMigration011(tx: DbExecutor) {
  const statements = [
    "ALTER TABLE bank_accounts ADD COLUMN kind TEXT NOT NULL DEFAULT 'bank' CHECK (kind IN ('bank', 'cash'))",
    'ALTER TABLE bank_accounts ADD COLUMN use_for_expenses INTEGER NOT NULL DEFAULT 1 CHECK (use_for_expenses IN (0, 1))',
    'ALTER TABLE bank_accounts ADD COLUMN receive_payments INTEGER NOT NULL DEFAULT 1 CHECK (receive_payments IN (0, 1))',
    'DROP INDEX IF EXISTS idx_payments_one_active_per_invoice',
    'CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id)',
  ]
  for (const sql of statements) tx.execute(sql)
}
