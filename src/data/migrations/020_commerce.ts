import type { DbExecutor } from '../db'
import { installSyncTriggers } from './012_sync_queue'

export function applyMigration020(tx: DbExecutor) {
  tx.execute(`CREATE TABLE catalog_items (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('goods', 'service')),
    pricing TEXT NOT NULL CHECK (pricing IN ('fixed', 'hourly') AND (kind = 'service' OR pricing = 'fixed')),
    unit TEXT NOT NULL, currency TEXT NOT NULL, rate INTEGER NOT NULL CHECK (rate >= 0),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)
  tx.execute(`CREATE TABLE trade_orders (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('purchase', 'sale')),
    status TEXT NOT NULL CHECK (status IN ('Draft', 'Confirmed', 'Completed', 'Cancelled')),
    order_date TEXT NOT NULL, completed_on TEXT, customer_id TEXT REFERENCES customers(id), supplier TEXT,
    project_id TEXT REFERENCES projects(id), currency TEXT NOT NULL,
    items TEXT NOT NULL CHECK (json_valid(items) AND json_type(items) = 'array' AND json_array_length(items) > 0),
    notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
    CHECK ((kind = 'sale' AND customer_id IS NOT NULL AND supplier IS NULL)
      OR (kind = 'purchase' AND customer_id IS NULL AND supplier IS NOT NULL)),
    CHECK ((status = 'Completed') = (completed_on IS NOT NULL))
  )`)
  tx.execute(`CREATE TABLE stock_adjustments (
    id TEXT PRIMARY KEY, catalog_id TEXT NOT NULL REFERENCES catalog_items(id),
    quantity_milli INTEGER NOT NULL CHECK (quantity_milli <> 0), adjustment_date TEXT NOT NULL, reason TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)
  tx.execute('CREATE INDEX idx_stock_adjustments_catalog ON stock_adjustments(catalog_id)')
  tx.execute('ALTER TABLE invoices ADD COLUMN sales_order_id TEXT REFERENCES trade_orders(id)')
  tx.execute('CREATE UNIQUE INDEX idx_one_order_invoice ON invoices(sales_order_id) WHERE deleted_at IS NULL AND sales_order_id IS NOT NULL')
  installSyncTriggers(tx)
}
