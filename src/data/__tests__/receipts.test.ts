// @ts-ignore Bun provides bun:test for repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import * as XLSX from 'xlsx'
import { makeBackup, restoreBackup } from '../backup'
import { openDatabase, setDbDriver, type DbClient } from '../db'
import { readWorkbook } from '../import'
import { runMigrations } from '../migrations'
import { createRepositories, type Repositories } from '../repositories'
import { MAX_RECEIPT_BYTES } from '../repositories/paymentReceipts'
import { withoutTaxColumns } from './oldBackup'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient
let r: Repositories
const pdf = { file_name: 'transfer.pdf', mime_type: 'application/pdf', size: 4, data: 'JVBERg==' }
const image = { file_name: 'slip.jpg', mime_type: 'image/jpeg', size: 3, data: '/9j/' }

beforeEach(async () => {
  setDbDriver(createBunSqliteDriver())
  db = openDatabase(':memory:')
  await runMigrations(db)
  r = createRepositories(db)
})
afterEach(() => { db.close(); setDbDriver(null) })

async function seed() {
  const bank = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Sample', currency: 'INR' })
  const customer = r.customers.create({ client_name: 'Client' })
  const project = r.projects.create({ name: 'Site', status: 'In Progress', customer_id: customer.id, fixed_fee: 100_000, contract_currency: 'INR' })
  const service = r.services.create({ customer_id: customer.id, description: 'Support', currency: 'INR', service_month: '2026-12', billing_period: 'Monthly', hourly_rate: 10_000 })
  r.serviceTimeLogs.create({ service_id: service.id, work_date: '2026-12-01', hours: 2 })
  const invoice = await r.invoices.create({ customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-02', currency: 'INR',
    billed_amount: 60_000, pay_to_bank_id: bank.id, service_ids: [service.id] })
  const pay = { invoice_id: invoice.id, bank_account_id: bank.id, amount: 60_000, status: 'Received' as const, date_received: '2026-12-05' }
  return { bank, customer, service, invoice, pay }
}

test('a receipt is optional, saves with the payment, and can change once the payment is locked', async () => {
  const { pay } = await seed()
  const payment = await r.payments.create(pay)
  expect(r.paymentReceipts.getByPayment(payment.id)).toBeNull()
  await r.paymentReceipts.save(payment.id, pdf)
  const first = r.paymentReceipts.getByPayment(payment.id)!
  expect(first).toMatchObject({ file_name: 'transfer.pdf', size: 4 })
  expect('data' in first).toBe(false)
  await r.paymentReceipts.save(payment.id, image)
  const second = r.paymentReceipts.getByPayment(payment.id)!
  expect(r.paymentReceipts.data(second.id)).toBe(image.data)
  expect(JSON.stringify(await makeBackup(db))).not.toContain(pdf.data)
  expect(r.payments.getById(payment.id)).toEqual(payment)
  await r.paymentReceipts.save(payment.id, null)
  expect(r.paymentReceipts.getByPayment(payment.id)).toBeNull()
})

test('an unusable receipt stops the whole payment from saving', async () => {
  const { pay } = await seed()
  await expect(r.payments.create({ ...pay, receipt: { ...pdf, mime_type: 'text/html' } })).rejects.toThrow('PDF or an image')
  await expect(r.payments.create({ ...pay, receipt: { ...pdf, size: MAX_RECEIPT_BYTES + 1 } })).rejects.toThrow('10 MB')
  expect(r.payments.list()).toHaveLength(0)
  const pending = await r.payments.create({ ...pay, status: 'Pending', date_received: null, receipt: pdf })
  await r.payments.update(pending.id, { amount: 50_000 })
  expect(r.paymentReceipts.getByPayment(pending.id)?.file_name).toBe('transfer.pdf')
  await r.payments.update(pending.id, { receipt: null })
  expect(r.paymentReceipts.getByPayment(pending.id)).toBeNull()
})

test('backups carry receipts but never the API key, and older backups still restore', async () => {
  const { pay } = await seed()
  const payment = await r.payments.create({ ...pay, receipt: pdf })
  r.settings.set('exchange_api_key', 'device-key')
  const backup = await makeBackup(db)
  expect(JSON.stringify(backup)).not.toContain('device-key')
  await restoreBackup(db, backup)
  expect(r.settings.get('exchange_api_key')).toBe('device-key')
  expect(r.paymentReceipts.data(r.paymentReceipts.getByPayment(payment.id)!.id)).toBe(pdf.data)

  // Version 10 has receipts, but no cash accounts or account switches yet.
  const beforeCash = await makeBackup(db)
  beforeCash.version = 10
  for (const row of beforeCash.tables.customers!) delete row.logo_uri
  for (const row of beforeCash.tables.invoices!) delete row.quote_stages
  for (const row of beforeCash.tables.invoices!) { delete row.line_items; delete row.sales_order_id }
  for (const row of beforeCash.tables.vendor_bills!) delete row.purchase_order_id
  withoutTaxColumns(beforeCash.tables)
  for (const row of beforeCash.tables.payments!) { delete row.bonus_amount; delete row.extra_payment_note }
  for (const row of beforeCash.tables.bank_accounts!) for (const key of ['kind', 'use_for_expenses', 'receive_payments']) delete row[key]
  const old = JSON.parse(JSON.stringify(beforeCash)) as typeof beforeCash
  await restoreBackup(db, beforeCash)
  expect(r.paymentReceipts.getByPayment(payment.id)?.file_name).toBe(pdf.file_name)
  expect(r.bankAccounts.list()[0]).toMatchObject({ kind: 'bank', use_for_expenses: 1, receive_payments: 1 })

  old.version = 9
  delete old.tables.payment_receipts
  old.tables.settings!.push({ ...old.tables.settings![0]!, key: 'exchange_api_key', value: 'key-in-old-backup' })
  await restoreBackup(db, old)
  expect(r.settings.get('exchange_api_key')).toBe('device-key')
  expect(r.payments.getById(payment.id)?.amount).toBe(60_000)
  expect(r.paymentReceipts.getByPayment(payment.id)).toBeNull()
})

test('editing an invoice keeps its billed service fee unless the services change', async () => {
  const { customer, service, invoice } = await seed()
  r.serviceTimeLogs.create({ service_id: service.id, work_date: '2026-12-08', hours: 9 })
  const edited = await r.invoices.update(invoice.id, { invoice_date: '2026-12-09', service_ids: [service.id] })
  expect(edited.billed_service_amount).toBe(20_000)
  const other = r.services.create({ customer_id: customer.id, description: 'Fix', currency: 'INR', service_month: '2026-12', billing_period: 'One-off', fixed_fee: 5_000 })
  expect((await r.invoices.update(invoice.id, { service_ids: [other.id] })).billed_service_amount).toBe(5_000)
})

test('a bill cannot be paid on a future date', async () => {
  const { bank } = await seed()
  const bill = r.payables.create({ vendor: 'Host', description: 'Server', bill_date: '2026-12-01', due_date: null, currency: 'INR', amount: 1_000, kind: 'business' })
  await expect(r.payables.pay({ bill_id: bill.id, bank_account_id: bank.id, payment_date: '2999-01-01', amount: 1_000 })).rejects.toThrow('future')
})

test('a sheet that nearly matches says which headings it needs', () => {
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Bank code', 'Currency', 'Account name'], ['B1', 'INR', 'Alex']]), 'Bank')
  const result = readWorkbook(XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string)
  expect(result.tables).toEqual({})
  expect(result.incomplete).toEqual([{ name: 'Bank', missing: ['Bank name'] }])
})
