import type { DbExecutor } from '../db'
import { installSyncTriggers } from './012_sync_queue'

/** Every column is optional. Empty means it was never entered, which is not the same as zero tax. */
export function applyMigration024(tx: DbExecutor) {
  tx.execute('ALTER TABLE invoices ADD COLUMN due_date TEXT')
  tx.execute('ALTER TABLE invoices ADD COLUMN gst_rate REAL CHECK (gst_rate IS NULL OR gst_rate BETWEEN 0 AND 100)')
  tx.execute('ALTER TABLE invoices ADD COLUMN hsn_sac TEXT')
  tx.execute('ALTER TABLE invoices ADD COLUMN place_of_supply TEXT')
  for (const table of ['vendor_bills', 'expense_items']) {
    tx.execute(`ALTER TABLE ${table} ADD COLUMN gst_amount INTEGER CHECK (gst_amount IS NULL OR (typeof(gst_amount) = 'integer' AND gst_amount BETWEEN 0 AND amount))`)
    tx.execute(`ALTER TABLE ${table} ADD COLUMN vendor_gstin TEXT`)
  }
  tx.execute('ALTER TABLE catalog_items ADD COLUMN minimum_stock REAL CHECK (minimum_stock IS NULL OR minimum_stock > 0)')
  tx.execute(`ALTER TABLE payments ADD COLUMN tds_amount INTEGER CHECK (
    tds_amount IS NULL OR (typeof(tds_amount) = 'integer' AND status = 'Received' AND
      ((amount > 0 AND tds_amount > 0) OR (amount < 0 AND tds_amount < 0)))
  )`)
  tx.execute(`CREATE TRIGGER trg_payments_tds_immutable BEFORE UPDATE OF tds_amount ON payments
    WHEN OLD.status = 'Received' AND NEW.tds_amount IS NOT OLD.tds_amount
    BEGIN SELECT RAISE(ABORT, 'Received payments are immutable.'); END`)
  // Reminders belong to one phone, and the triggers hold their own copy of that list.
  installSyncTriggers(tx)
}
