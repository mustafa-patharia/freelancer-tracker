import type { DbExecutor } from '../db'
import { nowIsoUtc } from '../ids'
import { installSyncTriggers } from './012_sync_queue'

export function applyMigration016(tx: DbExecutor) {
  tx.execute('ALTER TABLE money_in ADD COLUMN expense_id TEXT REFERENCES expense_items(id)')
  tx.execute('CREATE INDEX idx_money_in_expense ON money_in(expense_id)')
  tx.execute('ALTER TABLE expense_items ADD COLUMN billed_amount INTEGER CHECK(billed_amount > 0)')
  // Version 15's update trigger queues the backfill. Advance the stamp so remote copies accept it.
  tx.execute(`UPDATE expense_items SET billed_amount = project_amount,
    updated_at = MAX(?, COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds'), updated_at))
    WHERE invoice_id IS NOT NULL`, [nowIsoUtc()])
  tx.execute(`CREATE TABLE expense_receipts (
    id TEXT PRIMARY KEY,
    expense_id TEXT NOT NULL REFERENCES expense_items(id),
    file_name TEXT NOT NULL, mime_type TEXT NOT NULL,
    size INTEGER NOT NULL CHECK(size > 0), data TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)
  tx.execute('CREATE UNIQUE INDEX idx_expense_receipts_expense ON expense_receipts(expense_id) WHERE deleted_at IS NULL')
  installSyncTriggers(tx)
}
