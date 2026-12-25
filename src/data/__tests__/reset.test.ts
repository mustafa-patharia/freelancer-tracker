// @ts-ignore Bun provides bun:test for repository tests.
import { expect, test } from 'bun:test'
import { BACKUP_TABLES, resetData } from '../backup'
import { openDatabase, setDbDriver, type DbClient } from '../db'
import { runMigrations } from '../migrations'
import { createRepositories } from '../repositories'
import { pendingCount, setSyncState } from '../sync'
import { createBunSqliteDriver } from './bunSqliteDriver'

const rows = (db: DbClient, sql: string) => db.execute(sql).rows._array
const tables = (db: DbClient) => rows(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(row => String(row.name))
/** Everything stored, without the IDs and times that differ on every phone. */
const contents = (db: DbClient) => Object.fromEntries(tables(db).filter(name => !['schema_migrations', 'sync_queue'].includes(name)).map(name =>
  [name, rows(db, `SELECT * FROM "${name}"`).map(({ id: _id, created_at: _made, updated_at: _changed, ...row }) => row)]))
const schema = (db: DbClient) => rows(db, 'SELECT type, name, sql FROM sqlite_master ORDER BY type, name')

test('a reset leaves exactly what a new app has, with received payments, reversals and sync gone', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:'), fresh = openDatabase(':memory:')
  try {
    await runMigrations(db); await runMigrations(fresh)
    const r = createRepositories(db)
    const bank = r.bankAccounts.create({ holder: 'Alex Morgan', bank_name: 'Example', currency: 'INR', opening_balance: 5000 })
    const customer = r.customers.create({ client_name: 'Northwind Studio' })
    const project = r.projects.create({ name: 'Storefront', status: 'In Progress', customer_id: customer.id, agreed_hours: 1, rate_per_hour: 10000, contract_currency: 'INR' })
    const invoice = await r.invoices.create({ customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-01', currency: 'INR', billed_amount: 10000, pay_to_bank_id: bank.id })
    const payment = await r.payments.create({ invoice_id: invoice.id, bank_account_id: bank.id, status: 'Received', amount: 10000, date_received: '2026-12-02',
      receipt: { file_name: 'transfer.pdf', mime_type: 'application/pdf', size: 4, data: 'JVBERg==' } })
    await r.payments.void(payment.id, 'Entered twice')
    for (const key of ['exchange_api_key', 'ai_connection', 'app_lock_enabled', 'onboarding_done', 'name']) r.settings.set(key, '1')
    r.settings.set('tax_id_label', 'VAT')
    db.execute("DELETE FROM categories WHERE name = 'Website'")
    setSyncState(db, 'url', 'https://example.supabase.co')

    await resetData(db)
    expect(contents(db)).toEqual(contents(fresh))
    expect(schema(db)).toEqual(schema(fresh))
    expect(pendingCount(db)).toBe(0)
    expect(rows(db, 'PRAGMA foreign_key_check')).toHaveLength(0)
    // The app can be used straight away.
    expect(r.customers.create({ client_name: 'Apex Retail' }).code).toBe(createRepositories(fresh).customers.create({ client_name: 'Apex Retail' }).code)
  } finally { db.close(); fresh.close(); setDbDriver(null) }
})

test('no table is missed by a reset or a backup', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    expect(tables(db).filter(name => !['schema_migrations', 'sync_queue', 'sync_state'].includes(name))).toEqual([...BACKUP_TABLES].sort())
  } finally { db.close(); setDbDriver(null) }
})
