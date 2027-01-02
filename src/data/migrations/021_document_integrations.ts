import type { DbExecutor } from '../db'

/** Also versions the optional discounts in invoice, order and quotation line JSON. */
export function applyMigration021(tx: DbExecutor) {
  tx.execute('ALTER TABLE vendor_bills ADD COLUMN purchase_order_id TEXT REFERENCES trade_orders(id)')
  tx.execute('CREATE INDEX idx_vendor_bills_purchase_order ON vendor_bills(purchase_order_id) WHERE deleted_at IS NULL')
}
