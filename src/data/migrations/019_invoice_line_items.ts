import type { DbExecutor } from '../db'

export function applyMigration019(tx: DbExecutor) {
  tx.execute(`ALTER TABLE invoices ADD COLUMN line_items TEXT
    CHECK (line_items IS NULL OR (json_valid(line_items) AND json_type(line_items) = 'array'))`)
}
