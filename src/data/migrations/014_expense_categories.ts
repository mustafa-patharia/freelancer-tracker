import type { DbExecutor, SqlRow } from '../db'
import { installSyncTriggers } from './012_sync_queue'

/** Every phone starts with the same IDs and an old date, so phones share one copy and any edit wins over it. */
export const DEFAULT_EXPENSE_CATEGORIES: readonly SqlRow[] = [
  'Software', 'Equipment', 'Internet and Phone', 'Travel', 'Food', 'Office', 'Fees and Taxes',
].map((name, index) => ({
  id: `00000000-0000-7000-8000-0000000000${String(index + 1).padStart(2, '0')}`, name, sort: index + 1,
  created_at: '1970-01-01T00:00:00.000Z', updated_at: '1970-01-01T00:00:00.000Z', deleted_at: null,
}))

export function seedExpenseCategories(tx: DbExecutor) {
  for (const row of DEFAULT_EXPENSE_CATEGORIES) {
    const columns = Object.keys(row)
    tx.execute(`INSERT INTO expense_categories (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, columns.map(column => row[column]!))
  }
}

/** An optional label on an expense. No total depends on it. */
export function applyMigration014(tx: DbExecutor) {
  tx.execute(`CREATE TABLE expense_categories (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)
  tx.execute('CREATE UNIQUE INDEX idx_expense_categories_name_active ON expense_categories(name) WHERE deleted_at IS NULL')
  tx.execute('ALTER TABLE expense_items ADD COLUMN category_id TEXT REFERENCES expense_categories(id)')
  tx.execute('CREATE INDEX idx_expense_items_category ON expense_items(category_id)')
  seedExpenseCategories(tx)
  installSyncTriggers(tx)
}
