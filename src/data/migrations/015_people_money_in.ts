import type { DbExecutor } from '../db'
import { installSyncTriggers } from './012_sync_queue'

/**
 * People you pay for, or who pay for you; money that comes in without an invoice; and checks of an account against the bank.
 * An expense is now paid by an account or by a person, so its account can be empty and the table is rebuilt.
 */
export function applyMigration015(tx: DbExecutor) {
  tx.execute(`CREATE TABLE people (
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)

  tx.execute(`CREATE TABLE expense_items_new (
    id TEXT PRIMARY KEY, expense_date TEXT NOT NULL, description TEXT NOT NULL,
    bank_account_id TEXT REFERENCES bank_accounts(id),
    currency TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
    kind TEXT NOT NULL CHECK(kind IN ('freelance', 'project', 'personal')),
    project_id TEXT REFERENCES projects(id),
    cost_treatment TEXT CHECK(cost_treatment IN ('included', 'excluded')),
    project_amount INTEGER CHECK(project_amount > 0),
    project_currency TEXT,
    invoice_id TEXT REFERENCES invoices(id),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
    category_id TEXT REFERENCES expense_categories(id),
    for_person_id TEXT REFERENCES people(id),
    paid_by_person_id TEXT REFERENCES people(id),
    CHECK ((kind = 'project' AND project_id IS NOT NULL AND cost_treatment IS NOT NULL AND project_amount IS NOT NULL AND project_currency IS NOT NULL)
      OR (kind <> 'project' AND project_id IS NULL AND cost_treatment IS NULL AND project_amount IS NULL AND project_currency IS NULL)),
    CHECK (invoice_id IS NULL OR (kind = 'project' AND cost_treatment = 'excluded')),
    CHECK ((bank_account_id IS NULL) <> (paid_by_person_id IS NULL)),
    CHECK (for_person_id IS NULL OR (kind = 'personal' AND paid_by_person_id IS NULL))
  )`)
  const columns = `id, expense_date, description, bank_account_id, currency, amount, kind, project_id, cost_treatment,
    project_amount, project_currency, invoice_id, created_at, updated_at, deleted_at, category_id`
  tx.execute(`INSERT INTO expense_items_new (${columns}) SELECT ${columns} FROM expense_items`)
  tx.execute('DROP TABLE expense_items')
  tx.execute('ALTER TABLE expense_items_new RENAME TO expense_items')
  for (const [name, column] of [['bank', 'bank_account_id'], ['project', 'project_id'], ['invoice', 'invoice_id'], ['category', 'category_id'], ['for', 'for_person_id'], ['paid_by', 'paid_by_person_id']]) {
    tx.execute(`CREATE INDEX idx_expense_items_${name} ON expense_items(${column})`)
  }

  tx.execute(`CREATE TABLE money_in (
    id TEXT PRIMARY KEY, received_date TEXT NOT NULL, description TEXT NOT NULL,
    bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id),
    currency TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
    kind TEXT NOT NULL CHECK(kind IN ('refund', 'repayment', 'held', 'interest', 'other')),
    refund_of TEXT CHECK(refund_of IN ('personal', 'business')),
    person_id TEXT REFERENCES people(id),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
    CHECK ((kind = 'refund') = (refund_of IS NOT NULL)),
    CHECK ((kind IN ('repayment', 'held')) = (person_id IS NOT NULL))
  )`)
  tx.execute('CREATE INDEX idx_money_in_bank ON money_in(bank_account_id)')
  tx.execute('CREATE INDEX idx_money_in_person ON money_in(person_id)')

  tx.execute(`CREATE TABLE account_checks (
    id TEXT PRIMARY KEY, bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id), check_date TEXT NOT NULL,
    tracker_balance INTEGER NOT NULL, actual_balance INTEGER NOT NULL,
    expense_id TEXT REFERENCES expense_items(id),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  )`)
  tx.execute('CREATE INDEX idx_account_checks_bank ON account_checks(bank_account_id)')
  installSyncTriggers(tx)
}
