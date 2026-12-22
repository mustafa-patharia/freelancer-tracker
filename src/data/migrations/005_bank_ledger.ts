import type { DbExecutor } from '../db'

/** Keep historical currency-only expenses/opening savings intact until explicitly allocated. */
export function applyMigration005(tx: DbExecutor) {
  const statements = [
    'ALTER TABLE bank_accounts ADD COLUMN opening_balance INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE bank_accounts ADD COLUMN show_on_dashboard INTEGER NOT NULL DEFAULT 1 CHECK (show_on_dashboard IN (0, 1))',
    'ALTER TABLE expenses ADD COLUMN bank_account_id TEXT REFERENCES bank_accounts(id)',
    'DROP INDEX idx_expenses_month_currency_active',
    'CREATE UNIQUE INDEX idx_expenses_unallocated ON expenses(month, currency) WHERE deleted_at IS NULL AND bank_account_id IS NULL',
    'CREATE UNIQUE INDEX idx_expenses_bank_month ON expenses(month, bank_account_id) WHERE deleted_at IS NULL AND bank_account_id IS NOT NULL',
    `CREATE TABLE bank_transfers (
      id TEXT PRIMARY KEY,
      transfer_date TEXT NOT NULL,
      from_bank_id TEXT NOT NULL REFERENCES bank_accounts(id),
      to_bank_id TEXT NOT NULL REFERENCES bank_accounts(id),
      from_currency TEXT NOT NULL,
      to_currency TEXT NOT NULL,
      sent_amount INTEGER NOT NULL CHECK (sent_amount > 0),
      received_amount INTEGER NOT NULL CHECK (received_amount > 0),
      exchange_rate REAL NOT NULL CHECK (exchange_rate > 0),
      rate_source TEXT NOT NULL CHECK (rate_source IN ('same_currency', 'manual', 'api')),
      rate_date TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      CHECK (from_bank_id <> to_bank_id)
    )`,
    'CREATE INDEX idx_transfers_from ON bank_transfers(from_bank_id)',
    'CREATE INDEX idx_transfers_to ON bank_transfers(to_bank_id)',
  ]
  for (const sql of statements) tx.execute(sql)
}
