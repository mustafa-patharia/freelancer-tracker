import type { DbExecutor } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'

const SEED_CATEGORIES = [
  'SaaS Platform',
  'Website',
  'Cybersecurity',
  'Mobile Apps',
  'E-commerce',
  'ERP Integrations',
  'Backend Service',
] as const

export const MIGRATION_001_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name_active
    ON categories(name) WHERE deleted_at IS NULL`,

  `CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    client_name TEXT NOT NULL,
    billing_name TEXT,
    billing_address TEXT,
    billing_email TEXT,
    tax_id TEXT,
    mobile TEXT,
    website TEXT,
    default_payer TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_client_name_active
    ON customers(client_name) WHERE deleted_at IS NULL`,

  `CREATE TABLE IF NOT EXISTS bank_accounts (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    currency TEXT NOT NULL CHECK (currency IN ('INR', 'AED')),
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

  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    start_date TEXT,
    name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Completed', 'In Progress', 'Quotation Sent', 'In Discussion', 'Rejected')),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    category_id TEXT REFERENCES categories(id),
    agreed_hours REAL,
    rate_per_hour INTEGER,
    contract_currency TEXT CHECK (contract_currency IS NULL OR contract_currency IN ('INR', 'AED')),
    planning_rate_override REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_name_active
    ON projects(name) WHERE deleted_at IS NULL`,

  `CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    description TEXT NOT NULL,
    currency TEXT NOT NULL CHECK (currency IN ('INR', 'AED')),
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

  `CREATE TABLE IF NOT EXISTS service_time_logs (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL REFERENCES services(id),
    work_date TEXT NOT NULL,
    hours REAL NOT NULL CHECK (hours > 0),
    description TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    invoice_date TEXT NOT NULL,
    currency TEXT NOT NULL CHECK (currency IN ('INR', 'AED')),
    billed_amount INTEGER NOT NULL,
    pay_to_bank_id TEXT NOT NULL REFERENCES bank_accounts(id),
    invoice_pct REAL CHECK (invoice_pct IS NULL OR (invoice_pct >= 0 AND invoice_pct <= 1)),
    bonus_received INTEGER,
    invoice_fx_rate REAL,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    project_id TEXT REFERENCES projects(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS invoice_services (
    invoice_id TEXT NOT NULL REFERENCES invoices(id),
    service_id TEXT NOT NULL REFERENCES services(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    PRIMARY KEY (invoice_id, service_id)
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_invoice_services_service_unique
    ON invoice_services(service_id) WHERE deleted_at IS NULL`,

  `CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    invoice_id TEXT NOT NULL REFERENCES invoices(id),
    date_received TEXT,
    payer TEXT,
    bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id),
    amount INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Received', 'Pending')),
    fx_rate REAL,
    project_credit_override INTEGER,
    fx_used REAL,
    settled_invoice_ccy INTEGER,
    amount_inr INTEGER,
    amount_aed INTEGER,
    project_credit INTEGER,
    project_receipt_inr INTEGER,
    reverses_payment_id TEXT REFERENCES payments(id),
    voided_at TEXT,
    void_reason TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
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
      AND NEW.fx_rate IS OLD.fx_rate
      AND NEW.project_credit_override IS OLD.project_credit_override
      AND NEW.fx_used IS OLD.fx_used
      AND NEW.settled_invoice_ccy IS OLD.settled_invoice_ccy
      AND NEW.amount_inr IS OLD.amount_inr
      AND NEW.amount_aed IS OLD.amount_aed
      AND NEW.project_credit IS OLD.project_credit
      AND NEW.project_receipt_inr IS OLD.project_receipt_inr
      AND NEW.reverses_payment_id IS OLD.reverses_payment_id
      AND NEW.created_at IS OLD.created_at
      AND NEW.deleted_at IS OLD.deleted_at
    )
    BEGIN
      SELECT RAISE(ABORT, 'Received payments are immutable; only voiding once is allowed.');
    END`,

  `CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    month TEXT NOT NULL,
    personal_inr INTEGER NOT NULL DEFAULT 0,
    business_inr INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_month_active
    ON expenses(month) WHERE deleted_at IS NULL`,

  `CREATE TABLE IF NOT EXISTS fx_rates (
    date TEXT NOT NULL,
    base TEXT NOT NULL CHECK (base IN ('AED', 'INR')),
    quote TEXT NOT NULL CHECK (quote IN ('AED', 'INR')),
    rate REAL NOT NULL CHECK (rate > 0),
    fetched_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    PRIMARY KEY (date, base, quote)
  )`,
]

export function applyMigration001(tx: DbExecutor): void {
  for (const statement of MIGRATION_001_STATEMENTS) {
    tx.execute(statement)
  }
  seedStart(tx)
}

/** What a new app starts with. Resetting the app puts it back. */
export function seedStart(tx: DbExecutor): void {
  const now = nowIsoUtc()
  tx.execute(
    `INSERT OR IGNORE INTO settings (key, value, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, NULL)`,
    ['tax_id_label', 'PAN', now, now],
  )

  SEED_CATEGORIES.forEach((name, index) => {
    tx.execute(
      `INSERT OR IGNORE INTO categories (id, name, sort, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, NULL)`,
      [uuidV7(), name, index + 1, now, now],
    )
  })
}
