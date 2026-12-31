import type { DbExecutor } from '../db'
import { installSyncTriggers } from './012_sync_queue'

/** Items, stages and timeline are JSON in the quotation's own row, so a quotation always syncs whole. */
export function applyMigration018(tx: DbExecutor) {
  tx.execute(`CREATE TABLE quotations (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE,
    project_id TEXT NOT NULL REFERENCES projects(id),
    kind TEXT NOT NULL CHECK(kind IN ('original', 'additional')),
    status TEXT NOT NULL CHECK(status IN ('Draft', 'Sent', 'Approved', 'Declined')),
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
    quote_date TEXT NOT NULL, valid_until TEXT, currency TEXT NOT NULL,
    items TEXT NOT NULL, discount INTEGER NOT NULL DEFAULT 0 CHECK(discount >= 0),
    tax_label TEXT, tax_pct REAL CHECK(tax_pct >= 0 AND tax_pct <= 100),
    scope TEXT, exclusions TEXT, terms TEXT,
    delivery_days INTEGER CHECK(delivery_days >= 0), timeline TEXT NOT NULL, stages TEXT NOT NULL,
    sent_on TEXT, approved_on TEXT, fee_before INTEGER, status_before TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
    CHECK ((status = 'Approved') = (approved_on IS NOT NULL))
  )`)
  tx.execute('CREATE INDEX idx_quotations_project ON quotations(project_id)')
  tx.execute('ALTER TABLE invoices ADD COLUMN quote_stages TEXT')
  installSyncTriggers(tx)
}
