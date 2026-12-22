import type { DbExecutor } from '../db'

export function applyMigration007(tx: DbExecutor) {
  tx.execute(`CREATE TABLE expense_items (
    id TEXT PRIMARY KEY, expense_date TEXT NOT NULL, description TEXT NOT NULL,
    bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id),
    currency TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
    kind TEXT NOT NULL CHECK(kind IN ('freelance', 'project', 'personal')),
    project_id TEXT REFERENCES projects(id),
    cost_treatment TEXT CHECK(cost_treatment IN ('included', 'excluded')),
    project_amount INTEGER CHECK(project_amount > 0),
    project_currency TEXT,
    invoice_id TEXT REFERENCES invoices(id),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
    CHECK ((kind = 'project' AND project_id IS NOT NULL AND cost_treatment IS NOT NULL AND project_amount IS NOT NULL AND project_currency IS NOT NULL)
      OR (kind <> 'project' AND project_id IS NULL AND cost_treatment IS NULL AND project_amount IS NULL AND project_currency IS NULL)),
    CHECK (invoice_id IS NULL OR (kind = 'project' AND cost_treatment = 'excluded'))
  )`)
  tx.execute('CREATE INDEX idx_expense_items_bank ON expense_items(bank_account_id)')
  tx.execute('CREATE INDEX idx_expense_items_project ON expense_items(project_id)')
  tx.execute('CREATE INDEX idx_expense_items_invoice ON expense_items(invoice_id)')
  tx.execute('ALTER TABLE invoices ADD COLUMN reimbursement_amount INTEGER NOT NULL DEFAULT 0')
}
