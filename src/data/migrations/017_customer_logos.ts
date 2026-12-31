import type { DbExecutor } from '../db'

export function applyMigration017(tx: DbExecutor) {
  tx.execute('ALTER TABLE customers ADD COLUMN logo_uri TEXT')
}
