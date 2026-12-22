import type { DbExecutor } from '../db'

export function applyMigration006(tx: DbExecutor) {
  tx.execute(`CREATE TABLE vendor_bills (
    id TEXT PRIMARY KEY, vendor TEXT NOT NULL, description TEXT NOT NULL,
    bill_date TEXT NOT NULL, due_date TEXT, currency TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    kind TEXT NOT NULL CHECK(kind IN ('business', 'personal')),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)
  tx.execute(`CREATE TABLE bill_payments (
    id TEXT PRIMARY KEY, bill_id TEXT NOT NULL REFERENCES vendor_bills(id),
    bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id),
    payment_date TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
    currency TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)
  tx.execute('CREATE INDEX idx_bill_payments_bill ON bill_payments(bill_id)')
  tx.execute('CREATE INDEX idx_bill_payments_bank ON bill_payments(bank_account_id)')
}
