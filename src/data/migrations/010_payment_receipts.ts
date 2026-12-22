import type { DbExecutor } from '../db'

/** The file lives in the database (base64), so it saves with its payment and travels in backups. */
export function applyMigration010(tx: DbExecutor) {
  tx.execute(`CREATE TABLE payment_receipts (
    id TEXT PRIMARY KEY,
    payment_id TEXT NOT NULL REFERENCES payments(id),
    file_name TEXT NOT NULL, mime_type TEXT NOT NULL,
    size INTEGER NOT NULL CHECK(size > 0), data TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)
  tx.execute('CREATE UNIQUE INDEX idx_payment_receipts_payment ON payment_receipts(payment_id) WHERE deleted_at IS NULL')
}
