import type { DbExecutor } from '../db'

export function applyMigration008(tx: DbExecutor) {
  tx.execute(`ALTER TABLE projects ADD COLUMN fixed_fee INTEGER
    CHECK(fixed_fee IS NULL OR (typeof(fixed_fee) = 'integer' AND fixed_fee >= 0))`)
}
