import type { DbExecutor } from '../db'

/**
 * Money stays in its own currency: nothing is converted any more.
 *
 * - An invoice can name one second currency it may be paid in, with the agreed amount in it.
 * - A payment keeps the currency it arrived in (its bank's), so totals can be kept per currency.
 * - An invoice already paid into a bank in another currency was settled through a rate. It gets that
 *   currency as its second currency, with the amount that covered the billed amount, so it stays paid.
 * - Expenses get a currency; a month can hold one row per currency. Old rows were rupees.
 * - The opening savings setting, which was rupees, becomes the INR opening balance.
 *
 * The received-payment trigger is dropped while payments are backfilled, then rebuilt to guard
 * the new column too. The currency list is written out so this migration never changes.
 */
const CURRENCY_CHECK = `IN ('INR', 'AED', 'SAR', 'USD', 'CAD', 'AUD', 'EUR', 'GBP')`

/** This invoice's live received payment, made in a currency other than the invoice's. */
const SETTLED_ACROSS = `p.invoice_id = invoices.id AND p.status = 'Received' AND p.deleted_at IS NULL
  AND p.voided_at IS NULL AND p.reverses_payment_id IS NULL AND p.currency != invoices.currency
  AND p.settled_invoice_ccy > 0`

export const MIGRATION_004_STATEMENTS: readonly string[] = [
  `ALTER TABLE invoices ADD COLUMN alt_currency TEXT CHECK (alt_currency IS NULL OR alt_currency ${CURRENCY_CHECK})`,
  'ALTER TABLE invoices ADD COLUMN alt_amount INTEGER',

  'DROP TRIGGER IF EXISTS trg_payments_received_immutable_update',
  `ALTER TABLE payments ADD COLUMN currency TEXT CHECK (currency IS NULL OR currency ${CURRENCY_CHECK})`,
  'UPDATE payments SET currency = (SELECT currency FROM bank_accounts WHERE bank_accounts.id = payments.bank_account_id)',
  `UPDATE invoices SET
    alt_currency = (SELECT p.currency FROM payments p WHERE ${SETTLED_ACROSS} ORDER BY p.created_at DESC LIMIT 1),
    alt_amount = (SELECT CAST(ROUND(p.amount * invoices.billed_amount * 1.0 / p.settled_invoice_ccy) AS INTEGER)
      FROM payments p WHERE ${SETTLED_ACROSS} ORDER BY p.created_at DESC LIMIT 1)
    WHERE EXISTS (SELECT 1 FROM payments p WHERE ${SETTLED_ACROSS})`,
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
      AND NEW.currency IS OLD.currency
      AND NEW.reverses_payment_id IS OLD.reverses_payment_id
      AND NEW.created_at IS OLD.created_at
      AND NEW.deleted_at IS OLD.deleted_at
    )
    BEGIN
      SELECT RAISE(ABORT, 'Received payments are immutable; only voiding once is allowed.');
    END`,

  `CREATE TABLE expenses_new (
    id TEXT PRIMARY KEY,
    month TEXT NOT NULL,
    currency TEXT NOT NULL CHECK (currency ${CURRENCY_CHECK}),
    personal INTEGER NOT NULL DEFAULT 0,
    business INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `INSERT INTO expenses_new SELECT id, month, 'INR', personal_inr, business_inr, notes, created_at, updated_at, deleted_at
    FROM expenses`,
  'DROP TABLE expenses',
  'ALTER TABLE expenses_new RENAME TO expenses',
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_month_currency_active
    ON expenses(month, currency) WHERE deleted_at IS NULL`,

  "UPDATE settings SET key = 'opening_savings_INR' WHERE key = 'opening_savings_inr'",
]

export function applyMigration004(tx: DbExecutor): void {
  for (const statement of MIGRATION_004_STATEMENTS) tx.execute(statement)
}
