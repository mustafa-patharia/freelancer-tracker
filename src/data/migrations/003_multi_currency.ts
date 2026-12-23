import type { DbExecutor } from '../db'

/**
 * Opens the app to more currencies and moves every exchange rate to a rate map (JSON text).
 *
 * SQLite cannot change a CHECK constraint in place, so each table with a currency check is rebuilt
 * (create new, copy, drop old, rename), with foreign keys off as SQLite documents. The old single
 * rates were always INR per AED, so each becomes {"AED":1,"INR":rate} and keeps its meaning.
 * The list is written out here, not imported, so this migration never changes after it ships.
 */
const CURRENCY_CHECK = `IN ('INR', 'AED', 'SAR', 'USD', 'CAD', 'AUD', 'EUR', 'GBP')`

function aedInrMap(column: string) {
  return `CASE WHEN ${column} IS NULL THEN NULL ELSE '{"AED":1,"INR":' || ${column} || '}' END`
}

export const MIGRATION_003_STATEMENTS: readonly string[] = [
  'DROP TRIGGER IF EXISTS trg_payments_received_immutable_delete',
  'DROP TRIGGER IF EXISTS trg_payments_received_immutable_update',

  `CREATE TABLE bank_accounts_new (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    currency TEXT NOT NULL CHECK (currency ${CURRENCY_CHECK}),
    holder TEXT NOT NULL,
    bank_name TEXT NOT NULL,
    account_number TEXT,
    ifsc_swift TEXT,
    iban TEXT,
    upi_id TEXT,
    nickname TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `INSERT INTO bank_accounts_new SELECT id, code, currency, holder, bank_name, account_number, ifsc_swift,
    iban, upi_id, nickname, created_at, updated_at, deleted_at FROM bank_accounts`,
  'DROP TABLE bank_accounts',
  'ALTER TABLE bank_accounts_new RENAME TO bank_accounts',

  `CREATE TABLE projects_new (
    id TEXT PRIMARY KEY,
    start_date TEXT,
    name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Completed', 'In Progress', 'Quotation Sent', 'In Discussion', 'Rejected')),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    category_id TEXT REFERENCES categories(id),
    agreed_hours REAL,
    rate_per_hour INTEGER,
    contract_currency TEXT CHECK (contract_currency IS NULL OR contract_currency ${CURRENCY_CHECK}),
    planning_rates TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `INSERT INTO projects_new SELECT id, start_date, name, status, customer_id, category_id, agreed_hours,
    rate_per_hour, contract_currency, ${aedInrMap('planning_rate_override')}, created_at, updated_at, deleted_at
    FROM projects`,
  'DROP TABLE projects',
  'ALTER TABLE projects_new RENAME TO projects',
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_name_active
    ON projects(name) WHERE deleted_at IS NULL`,

  `CREATE TABLE services_new (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    description TEXT NOT NULL,
    currency TEXT NOT NULL CHECK (currency ${CURRENCY_CHECK}),
    service_month TEXT NOT NULL,
    billing_period TEXT NOT NULL CHECK (billing_period IN ('Weekly', 'Monthly', 'One-off')),
    hours_reserved REAL,
    manual_billable_hours REAL,
    hourly_rate INTEGER,
    excess_hourly_rate INTEGER,
    fixed_fee INTEGER,
    linked_project_id TEXT REFERENCES projects(id),
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `INSERT INTO services_new SELECT id, code, customer_id, description, currency, service_month, billing_period,
    hours_reserved, manual_billable_hours, hourly_rate, excess_hourly_rate, fixed_fee, linked_project_id, notes,
    created_at, updated_at, deleted_at FROM services`,
  'DROP TABLE services',
  'ALTER TABLE services_new RENAME TO services',

  `CREATE TABLE invoices_new (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    invoice_date TEXT NOT NULL,
    currency TEXT NOT NULL CHECK (currency ${CURRENCY_CHECK}),
    billed_amount INTEGER NOT NULL,
    pay_to_bank_id TEXT NOT NULL REFERENCES bank_accounts(id),
    invoice_pct REAL CHECK (invoice_pct IS NULL OR (invoice_pct >= 0 AND invoice_pct <= 1)),
    bonus_received INTEGER,
    fx_rates TEXT,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    project_id TEXT REFERENCES projects(id),
    short_pay_approved_at TEXT,
    short_pay_amount INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `INSERT INTO invoices_new SELECT id, code, invoice_date, currency, billed_amount, pay_to_bank_id, invoice_pct,
    bonus_received, ${aedInrMap('invoice_fx_rate')}, customer_id, project_id, short_pay_approved_at,
    short_pay_amount, created_at, updated_at, deleted_at FROM invoices`,
  'DROP TABLE invoices',
  'ALTER TABLE invoices_new RENAME TO invoices',

  `CREATE TABLE payments_new (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    invoice_id TEXT NOT NULL REFERENCES invoices(id),
    date_received TEXT,
    payer TEXT,
    bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id),
    amount INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Received', 'Pending')),
    fx_rates TEXT,
    project_credit_override INTEGER,
    rates_used TEXT,
    settled_invoice_ccy INTEGER,
    amount_home INTEGER,
    home_currency TEXT NOT NULL DEFAULT 'INR' CHECK (home_currency ${CURRENCY_CHECK}),
    project_credit INTEGER,
    project_receipt_home INTEGER,
    reverses_payment_id TEXT REFERENCES payments(id),
    voided_at TEXT,
    void_reason TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `INSERT INTO payments_new SELECT id, code, invoice_id, date_received, payer, bank_account_id, amount, status,
    ${aedInrMap('fx_rate')}, project_credit_override, ${aedInrMap('fx_used')}, settled_invoice_ccy, amount_inr,
    'INR', project_credit, project_receipt_inr, reverses_payment_id, voided_at, void_reason,
    created_at, updated_at, deleted_at FROM payments`,
  'DROP TABLE payments',
  'ALTER TABLE payments_new RENAME TO payments',
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_one_active_per_invoice
    ON payments(invoice_id)
    WHERE deleted_at IS NULL AND reverses_payment_id IS NULL AND voided_at IS NULL`,
  `CREATE TRIGGER IF NOT EXISTS trg_payments_received_immutable_delete
    BEFORE DELETE ON payments
    FOR EACH ROW
    WHEN OLD.status = 'Received'
    BEGIN
      SELECT RAISE(ABORT, 'Received payments are immutable and cannot be deleted.');
    END`,
  `CREATE TRIGGER IF NOT EXISTS trg_payments_received_immutable_update
    BEFORE UPDATE ON payments
    FOR EACH ROW
    WHEN OLD.status = 'Received' AND NOT (
      OLD.voided_at IS NULL
      AND OLD.reverses_payment_id IS NULL
      AND NEW.voided_at IS NOT NULL
      AND NEW.void_reason IS NOT NULL
      AND length(trim(NEW.void_reason)) > 0
      AND NEW.id IS OLD.id
      AND NEW.code IS OLD.code
      AND NEW.invoice_id IS OLD.invoice_id
      AND NEW.date_received IS OLD.date_received
      AND NEW.payer IS OLD.payer
      AND NEW.bank_account_id IS OLD.bank_account_id
      AND NEW.amount IS OLD.amount
      AND NEW.status IS OLD.status
      AND NEW.fx_rates IS OLD.fx_rates
      AND NEW.project_credit_override IS OLD.project_credit_override
      AND NEW.rates_used IS OLD.rates_used
      AND NEW.settled_invoice_ccy IS OLD.settled_invoice_ccy
      AND NEW.amount_home IS OLD.amount_home
      AND NEW.home_currency IS OLD.home_currency
      AND NEW.project_credit IS OLD.project_credit
      AND NEW.project_receipt_home IS OLD.project_receipt_home
      AND NEW.reverses_payment_id IS OLD.reverses_payment_id
      AND NEW.created_at IS OLD.created_at
      AND NEW.deleted_at IS OLD.deleted_at
    )
    BEGIN
      SELECT RAISE(ABORT, 'Received payments are immutable; only voiding once is allowed.');
    END`,

  `CREATE TABLE fx_rates_new (
    date TEXT NOT NULL,
    base TEXT NOT NULL CHECK (base ${CURRENCY_CHECK}),
    quote TEXT NOT NULL CHECK (quote ${CURRENCY_CHECK}),
    rate REAL NOT NULL CHECK (rate > 0),
    fetched_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    PRIMARY KEY (date, base, quote)
  )`,
  'INSERT INTO fx_rates_new SELECT date, base, quote, rate, fetched_at, created_at, updated_at, deleted_at FROM fx_rates',
  'DROP TABLE fx_rates',
  'ALTER TABLE fx_rates_new RENAME TO fx_rates',

  // The single planning rate setting was INR per AED, like the columns above.
  `UPDATE settings SET key = 'planning_rates_manual',
    value = CASE WHEN CAST(trim(value) AS REAL) > 0 THEN '{"AED":1,"INR":' || CAST(trim(value) AS REAL) || '}' ELSE NULL END
    WHERE key = 'planning_rate_manual'`,
]

export function applyMigration003(tx: DbExecutor): void {
  for (const statement of MIGRATION_003_STATEMENTS) tx.execute(statement)
}
