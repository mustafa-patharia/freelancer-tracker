import type { DbExecutor } from '../db'

export function applyMigration002(tx: DbExecutor): void {
  tx.execute('ALTER TABLE invoices ADD COLUMN short_pay_approved_at TEXT')
  tx.execute('ALTER TABLE invoices ADD COLUMN short_pay_amount INTEGER')
}
