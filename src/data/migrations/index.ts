import type { DbClient, DbExecutor } from '../db'
import { nowIsoUtc } from '../ids'
import { applyMigration001 } from './001_initial'
import { applyMigration002 } from './002_invoice_short_pay'
import { applyMigration003 } from './003_multi_currency'
import { applyMigration004 } from './004_per_currency'
import { applyMigration005 } from './005_bank_ledger'
import { applyMigration006 } from './006_payables'
import { applyMigration007 } from './007_expense_items'
import { applyMigration008 } from './008_project_pricing'
import { applyMigration009 } from './009_invoice_service_snapshot'
import { applyMigration010 } from './010_payment_receipts'
import { applyMigration011 } from './011_cash_and_split_payments'
import { applyMigration012, installSyncTriggers } from './012_sync_queue'
import { applyMigration014 } from './014_expense_categories'
import { applyMigration016 } from './016_expense_links'
import { applyMigration015 } from './015_people_money_in'
import { applyMigration017 } from './017_customer_logos'
import { applyMigration018 } from './018_quotations'
import { applyMigration019 } from './019_invoice_line_items'
import { applyMigration020 } from './020_commerce'
import { applyMigration021 } from './021_document_integrations'
import { applyMigration022 } from './022_payment_bonus'
import { applyMigration023 } from './023_extra_payment_note'
import { applyMigration024 } from './024_tax_and_due_dates'

export interface Migration {
  version: number
  name: string
  apply: (tx: DbExecutor) => void
  /** Rebuilds tables, so it runs with foreign keys off and is checked before it commits. */
  rebuildsTables?: boolean
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: '001_initial',
    apply: applyMigration001,
  },
  {
    version: 2,
    name: '002_invoice_short_pay',
    apply: applyMigration002,
  },
  {
    version: 3,
    name: '003_multi_currency',
    apply: applyMigration003,
    rebuildsTables: true,
  },
  {
    version: 4,
    name: '004_per_currency',
    apply: applyMigration004,
    rebuildsTables: true,
  },
  { version: 5, name: '005_bank_ledger', apply: applyMigration005 },
  { version: 6, name: '006_payables', apply: applyMigration006 },
  { version: 7, name: '007_expense_items', apply: applyMigration007 },
  { version: 8, name: '008_project_pricing', apply: applyMigration008 },
  { version: 9, name: '009_invoice_service_snapshot', apply: applyMigration009 },
  { version: 10, name: '010_payment_receipts', apply: applyMigration010 },
  { version: 11, name: '011_cash_and_split_payments', apply: applyMigration011 },
  { version: 12, name: '012_sync_queue', apply: applyMigration012 },
  // The triggers hold their own copy of PHONE_SETTINGS, so a new phone-only setting needs them written again.
  { version: 13, name: '013_phone_appearance', apply: installSyncTriggers },
  { version: 14, name: '014_expense_categories', apply: applyMigration014 },
  { version: 15, name: '015_people_money_in', apply: applyMigration015, rebuildsTables: true },
  { version: 16, name: '016_expense_links', apply: applyMigration016 },
  { version: 17, name: '017_customer_logos', apply: applyMigration017 },
  { version: 18, name: '018_quotations', apply: applyMigration018 },
  { version: 19, name: '019_invoice_line_items', apply: applyMigration019 },
  { version: 20, name: '020_commerce', apply: applyMigration020 },
  { version: 21, name: '021_document_integrations', apply: applyMigration021 },
  { version: 22, name: '022_payment_bonus', apply: applyMigration022 },
  { version: 23, name: '023_extra_payment_note', apply: applyMigration023 },
  { version: 24, name: '024_tax_and_due_dates', apply: applyMigration024 },
]

export async function runMigrations(db: DbClient): Promise<number[]> {
  db.execute(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )`,
  )

  const applied = db.execute<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC',
  )
  const appliedSet = new Set(applied.rows._array.map((row) => row.version))
  const newlyApplied: number[] = []

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) continue
    // foreign_keys cannot change inside a transaction, so it is switched around it.
    if (migration.rebuildsTables) db.execute('PRAGMA foreign_keys = OFF')
    try {
      await db.transaction(async (tx) => {
        migration.apply(tx)
        if (migration.rebuildsTables) {
          const broken = tx.execute('PRAGMA foreign_key_check').rows.length
          if (broken > 0) throw new Error(`Migration ${migration.name} left ${broken} broken references.`)
        }
        tx.execute(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [migration.version, migration.name, nowIsoUtc()],
        )
      })
    } finally {
      if (migration.rebuildsTables) db.execute('PRAGMA foreign_keys = ON')
    }
    newlyApplied.push(migration.version)
  }

  return newlyApplied
}
