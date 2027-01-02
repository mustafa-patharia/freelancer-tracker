// @ts-ignore Bun provides bun:test for repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { makeBackup, restoreBackup } from '../backup'
import { calculateInvoice, invoiceItems, invoiceProjectIds } from '../../domain'
import { openDatabase, setDbDriver, type DbClient } from '../db'
import { runMigrations } from '../migrations'
import { SYNC_KEYS } from '../migrations/012_sync_queue'
import { createRepositories, type Repositories } from '../repositories'
import { firstSync, forgetSync, getSyncState, pendingCount, planFirstSync, projectUrl, publishableKey, syncNow, type OutgoingRow, type RemoteRow, type RemoteStore } from '../sync'
import { withoutTaxColumns } from './oldBackup'
import { createBunSqliteDriver } from './bunSqliteDriver'

declare const structuredClone: <T>(value: T) => T
declare const setTimeout: (action: (value: unknown) => void, ms: number) => unknown
declare const btoa: (text: string) => string

type Phone = { db: DbClient; r: Repositories }
type Saved = RemoteRow & { file: string | null; updated_at: string }

/** Behaves like the setup script: the newest change wins and every saved row gets the next number. */
function online() {
  const saved = new Map<string, Saved>()
  let seq = 0
  const store: RemoteStore & { saved: typeof saved; duringPush?: () => void; offline?: boolean } = {
    saved,
    async pull(after, limit) {
      if (store.offline) throw new Error('No connection.')
      return structuredClone([...saved.values()].filter(row => row.seq > after).sort((a, b) => a.seq - b.seq).slice(0, limit)
        .map(({ file: _file, updated_at: _updated, ...row }) => row))
    },
    async file(table, id) { return saved.get(`${table}/${id}`)?.file ?? null },
    async push(rows: OutgoingRow[]) {
      if (store.offline) throw new Error('No connection.')
      let taken = 0
      for (const row of structuredClone(rows)) {
        const key = `${row.table_name}/${row.record_id}`, current = saved.get(key)
        if (current && current.updated_at >= row.updated_at) continue
        saved.set(key, { ...row, seq: ++seq }); taken++
      }
      store.duringPush?.()
      return taken
    },
  }
  return store
}

const phones: DbClient[] = []
async function phone(): Promise<Phone> {
  const db = openDatabase(':memory:')
  await runMigrations(db)
  phones.push(db)
  return { db, r: createRepositories(db) }
}
beforeEach(() => setDbDriver(createBunSqliteDriver()))
afterEach(() => { phones.splice(0).forEach(db => db.close()); setDbDriver(null) })

const wait = () => new Promise(resolve => setTimeout(resolve, 3))
const pdf = { file_name: 'slip.pdf', mime_type: 'application/pdf', size: 4, data: 'JVBERg==' }
/** Everything that syncs, in a fixed order. */
function contents({ db }: Phone) {
  return Object.fromEntries(Object.entries(SYNC_KEYS).map(([table, keys]) => [table, db.execute(
    `SELECT * FROM ${table} ${table === 'settings' ? "WHERE key NOT IN ('exchange_api_key', 'app_lock_enabled', 'hide_amounts', 'appearance')" : ''} ORDER BY ${keys.join(', ')}`).rows._array]))
}
async function settle(remote: RemoteStore, ...all: Phone[]) {
  for (let round = 0; round < 3; round++) for (const one of all) await syncNow(one.db, remote)
}
async function seed({ r }: Phone) {
  const bank = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Sample', currency: 'INR', opening_balance: 5_000 })
  const cash = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Cash', currency: 'INR', kind: 'cash' })
  const customer = r.customers.create({ client_name: 'Client' })
  const project = r.projects.create({ name: 'Site', status: 'In Progress', customer_id: customer.id, category_id: r.categories.list()[0]!.id })
  const service = r.services.create({ customer_id: customer.id, description: 'Support', currency: 'INR', service_month: '2026-12', billing_period: 'Monthly', hourly_rate: 10_000 })
  r.serviceTimeLogs.create({ service_id: service.id, work_date: '2026-12-01', hours: 2 })
  const invoice = await r.invoices.create({ customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-02', currency: 'INR', billed_amount: 60_000, pay_to_bank_id: bank.id, service_ids: [service.id] })
  const payment = await r.payments.create({ invoice_id: invoice.id, bank_account_id: bank.id, amount: 40_000, status: 'Received', date_received: '2026-12-05', receipt: pdf })
  return { bank, cash, customer, project, service, invoice, payment }
}

test('sync carries invoice line links and actual receipt bonuses to another phone', async () => {
  const remote = online(), a = await phone(), b = await phone()
  const { bank, customer, project } = await seed(a)
  const service = a.r.services.create({ customer_id: customer.id, description: 'Follow-up', currency: 'INR',
    service_month: '2026-12', billing_period: 'One-off', fixed_fee: 1000 })
  const invoice = await a.r.invoices.create({ invoice_date: '2026-12-06', currency: 'INR', customer_id: customer.id,
    pay_to_bank_id: bank.id, billed_amount: 3000, items: [
      { project_id: project.id, description: 'Site improvements', pricing: 'fixed', unit: '', quantity: 1, rate: 2000 },
      { service_id: service.id, description: 'Follow-up', pricing: 'fixed', unit: '', quantity: 1, rate: 1000 },
    ] })
  const receipt = await a.r.payments.create({ status: 'Received', invoice_id: invoice.id, bank_account_id: bank.id,
    date_received: '2026-12-07', amount: 3500, extra_payment_note: 'Delivery' })
  await firstSync(a.db, remote, 'send')
  await firstSync(b.db, remote, 'receive')
  const copied = b.r.invoices.getById(invoice.id)!
  expect(invoiceProjectIds(copied)).toEqual([project.id])
  expect(copied.service_ids).toEqual([service.id])
  expect(b.r.payments.getById(receipt.id)).toMatchObject({ bonus_amount: 500, extra_payment_note: 'Delivery' })
  expect(calculateInvoice(copied, b.r.payments.listByInvoice(invoice.id))).toMatchObject({ status: 'PAID', paid_bonus: 500, applied: 3000 })
})

test('a new phone receives everything, receipts included, and nothing is counted twice', async () => {
  const remote = online(), a = await phone(), b = await phone()
  const { bank, customer, payment } = await seed(a)
  const items = [{ description: 'Replacement parts', pricing: 'fixed' as const, quantity: 4, unit: 'parts', rate: 250 }]
  const itemized = await a.r.invoices.create({ customer_id: customer.id, invoice_date: '2026-12-06', currency: 'INR', billed_amount: 1_000, pay_to_bank_id: bank.id, items })
  a.r.settings.set('exchange_api_key', 'phone-only-key')
  a.r.settings.set('hide_amounts', '0')
  a.r.settings.set('appearance', 'dark')
  b.r.settings.set('exchange_api_key', 'key-of-b')
  expect(await planFirstSync(a.db, remote)).toBe('send')
  await firstSync(a.db, remote, 'send')
  expect(pendingCount(a.db)).toBe(0)
  expect(JSON.stringify([...remote.saved.values()])).not.toContain('phone-only-key')
  expect([...remote.saved.keys()]).not.toContain('settings/hide_amounts')
  expect([...remote.saved.keys()]).not.toContain('settings/appearance')

  expect(await planFirstSync(b.db, remote)).toBe('receive')
  const first = await firstSync(b.db, remote, 'receive')
  expect(first.sent).toBe(0)
  expect(contents(b)).toEqual(contents(a))
  expect(invoiceItems(b.r.invoices.getById(itemized.id)!)).toEqual(items)
  expect(b.r.settings.get('exchange_api_key')).toBe('key-of-b')
  expect(b.r.paymentReceipts.data(b.r.paymentReceipts.getByPayment(payment.id)!.id)).toBe(pdf.data)
  expect(b.r.bankAccounts.list().find(row => row.id === bank.id)?.opening_balance).toBe(5_000)
  await settle(remote, a, b)
  expect(await syncNow(a.db, remote)).toEqual({ received: 0, sent: 0, notes: [] })
  expect(await syncNow(b.db, remote)).toEqual({ received: 0, sent: 0, notes: [] })
  // The lock on received payments is back in place.
  expect(() => b.db.execute('UPDATE payments SET amount = 1 WHERE id = ?', [payment.id])).toThrow('immutable')
})

test('a completed order and opening stock sync with the linked invoice and are counted once', async () => {
  const remote = online(), a = await phone(), b = await phone()
  const { bank, customer } = await seed(a)
  const product = await a.r.catalog.save({ name: 'Brackets', kind: 'goods', unit: 'units', pricing: 'fixed', currency: 'INR', rate: 1_000 }, undefined, 5)
  const items = [{ catalog_id: product.id, description: product.name, pricing: product.pricing, unit: product.unit, quantity: 2, rate: product.rate }]
  const order = await a.r.orders.save({ kind: 'sale', order_date: '2026-12-06', customer_id: customer.id, currency: 'INR', items })
  await a.r.orders.changeStatus(order.id, 'Confirmed')
  await a.r.orders.changeStatus(order.id, 'Completed', '2026-12-06')
  const invoice = await a.r.invoices.create({ items, sales_order_id: order.id, customer_id: customer.id, invoice_date: '2026-12-06', currency: 'INR', billed_amount: 2_000, pay_to_bank_id: bank.id })
  await firstSync(a.db, remote, 'send')
  await firstSync(b.db, remote, 'receive')
  expect(b.r.catalog.getById(product.id)?.stock).toBe(3)
  expect(b.r.orders.getInvoice(order.id)?.id).toBe(invoice.id)
  await settle(remote, a, b)
  expect(b.r.catalog.history(product.id).map(entry => entry.quantity).sort((x, y) => x - y)).toEqual([-2, 5])
})

test('edits, removals and a reversed payment reach the other phone, and the newest edit wins', async () => {
  const remote = online(), a = await phone(), b = await phone()
  const { customer, payment, cash } = await seed(a)
  await firstSync(a.db, remote, 'send'); await firstSync(b.db, remote, 'receive')
  a.r.customers.update(customer.id, { mobile: '111' })
  await wait()
  b.r.customers.update(customer.id, { mobile: '222' })
  await b.r.payments.void(payment.id, 'Wrong amount')
  b.r.bankAccounts.softDelete(cash.id)
  await settle(remote, b, a)
  expect(a.r.customers.getById(customer.id)?.mobile).toBe('222')
  expect(a.r.payments.getById(payment.id)?.void_reason).toBe('Wrong amount')
  expect(a.r.bankAccounts.getById(cash.id)).toBeNull()
  expect(contents(a)).toEqual(contents(b))
})

test('records made on both phones while offline are all kept, with their own numbers and names', async () => {
  const remote = online(), a = await phone(), b = await phone()
  await seed(a)
  await firstSync(a.db, remote, 'send'); await firstSync(b.db, remote, 'receive')
  remote.offline = true
  const onA = a.r.customers.create({ client_name: 'Same Name' })
  await wait()
  const onB = b.r.customers.create({ client_name: 'Same Name' })
  b.r.bankAccounts.create({ holder: 'Alex', bank_name: 'Third', currency: 'AED' })
  a.r.bankAccounts.create({ holder: 'Alex', bank_name: 'Fourth', currency: 'AED' })
  expect(onA.code).toBe(onB.code)
  await expect(syncNow(a.db, remote)).rejects.toThrow('No connection')
  expect(pendingCount(a.db)).toBe(2)
  remote.offline = false
  // B syncs first, so the earlier record arrives second and still keeps its number.
  await syncNow(b.db, remote)
  const { notes } = await syncNow(a.db, remote)
  expect(notes.length).toBe(3)
  await settle(remote, b, a)
  expect(contents(a)).toEqual(contents(b))
  for (const one of [a, b]) {
    expect(one.r.customers.getById(onA.id)).toMatchObject({ code: onA.code, client_name: 'Same Name' })
    expect(one.r.customers.getById(onB.id)?.client_name).toBe('Same Name (2)')
    expect(one.r.customers.getById(onB.id)?.code).not.toBe(onA.code)
    expect(new Set(one.r.bankAccounts.list().map(row => row.code)).size).toBe(4)
  }
})

test('one service on two invoices and two receipts on one payment settle the same way everywhere', async () => {
  const remote = online(), a = await phone(), b = await phone()
  const { customer, bank, payment } = await seed(a)
  const free = a.r.services.create({ customer_id: customer.id, description: 'Extra', currency: 'INR', service_month: '2026-12', billing_period: 'Monthly', hourly_rate: 10_000 })
  a.r.serviceTimeLogs.create({ service_id: free.id, work_date: '2026-12-08', hours: 1 })
  await a.r.paymentReceipts.save(payment.id, null)
  await firstSync(a.db, remote, 'send'); await firstSync(b.db, remote, 'receive')
  for (const one of [a, b]) {
    await one.r.invoices.create({ customer_id: customer.id, invoice_date: '2026-12-10', currency: 'INR', billed_amount: 1_000, pay_to_bank_id: bank.id, service_ids: [free.id] })
    await one.r.paymentReceipts.save(payment.id, pdf)
    await wait()
  }
  await settle(remote, a, b)
  expect(contents(a)).toEqual(contents(b))
  expect(a.db.execute('SELECT * FROM invoice_services WHERE service_id = ? AND deleted_at IS NULL', [free.id]).rows.length).toBe(1)
  expect(a.db.execute('SELECT * FROM payment_receipts WHERE deleted_at IS NULL').rows.length).toBe(1)
  expect(new Set(a.r.invoices.list().map(row => row.code)).size).toBe(3)
})

test('joining two phones that both have records asks first, and keeps one of each starting category', async () => {
  const remote = online(), a = await phone(), b = await phone()
  await seed(a)
  const categories = a.r.categories.list().length
  await firstSync(a.db, remote, 'send')
  await wait()
  const customer = b.r.customers.create({ client_name: 'Only on B' })
  const project = b.r.projects.create({ name: 'App', status: 'In Progress', customer_id: customer.id, category_id: b.r.categories.list()[1]!.id })
  expect(await planFirstSync(b.db, remote)).toBe('ask')
  await firstSync(b.db, remote, 'merge')
  await settle(remote, a, b)
  expect(contents(a)).toEqual(contents(b))
  expect(a.r.categories.list()).toHaveLength(categories)
  expect(a.r.projects.list().map(row => row.name).sort()).toEqual(['App', 'Site'])
  expect(a.r.categories.getById(a.r.projects.getById(project.id)!.category_id!)?.name).toBe(a.r.categories.list()[1]!.name)
})

test('expense categories are shared: a rename wins, twins join, and older online copies still work', async () => {
  const remote = online(), a = await phone()
  const { bank } = await seed(a)
  const [software, equipment] = a.r.expenseCategories.list()
  const expense = (one: Phone, description: string, category_id: string) => one.r.expenseItems.create({ expense_date: '2026-12-06', description, bank_account_id: bank.id, amount: 500, kind: 'freelance', project_id: null, cost_treatment: null, project_amount: null, category_id })
  a.r.expenseCategories.update(software!.id, { name: 'Apps' })
  await firstSync(a.db, remote, 'send')
  // This phone was set up later, with the starting names still on it.
  const b = await phone()
  await firstSync(b.db, remote, 'receive')
  expect(b.r.expenseCategories.getById(software!.id)?.name).toBe('Apps')

  const first = a.r.expenseCategories.create('Books')
  await wait()
  const later = b.r.expenseCategories.create('Books')
  const onA = expense(a, 'Novel', first.id), onB = expense(b, 'Atlas', later.id)
  await settle(remote, a, b)
  expect(contents(a)).toEqual(contents(b))
  expect(a.r.expenseCategories.list().filter(row => row.name === 'Books').map(row => row.id)).toEqual([first.id])
  expect([onA, onB].map(row => b.r.expenseItems.getById(row.id)!.category_id)).toEqual([first.id, first.id])
  expect(() => a.r.expenseCategories.softDelete(first.id)).toThrow('used by an expense')
  expect(a.r.expenseCategories.softDelete(equipment!.id)).toBe(true)

  // An online copy written before this list existed has no rows for it and no category on its expenses.
  for (const [key, row] of remote.saved) {
    if (row.table_name === 'expense_categories') remote.saved.delete(key)
    if (row.table_name === 'expense_items') delete row.data.category_id
  }
  const c = await phone()
  await firstSync(c.db, remote, 'receive')
  expect(c.r.expenseCategories.list()).toHaveLength(7)
  expect(c.r.expenseItems.list().map(row => row.category_id)).toEqual([null, null])
})

test('a row edited while it is being sent is sent again', async () => {
  const remote = online(), a = await phone()
  const { customer } = await seed(a)
  await wait()
  remote.duringPush = () => { remote.duringPush = undefined; a.r.customers.update(customer.id, { mobile: '999' }) }
  await firstSync(a.db, remote, 'send')
  expect(remote.saved.get(`customers/${customer.id}`)?.data.mobile).toBe('999')
  expect(pendingCount(a.db)).toBe(0)
})

test('an edit older than the online copy gives way on the next sync', async () => {
  const remote = online(), a = await phone(), b = await phone()
  const { customer } = await seed(a)
  await firstSync(a.db, remote, 'send'); await firstSync(b.db, remote, 'receive')
  // This phone's clock runs behind.
  b.db.execute("UPDATE customers SET mobile = 'late', updated_at = '2020-01-01T00:00:00.000Z' WHERE id = ?", [customer.id])
  await syncNow(b.db, remote)
  await syncNow(b.db, remote)
  expect(contents(b)).toEqual(contents(a))
})

test('a failed or newer online copy changes nothing on the phone', async () => {
  const remote = online(), a = await phone(), b = await phone()
  const { payment } = await seed(a)
  await firstSync(a.db, remote, 'send')
  const before = contents(b), key = [...remote.saved.keys()].find(name => name.startsWith('customers/'))!
  const row = remote.saved.get(key)!
  remote.saved.delete(key)
  await expect(firstSync(b.db, remote, 'receive')).rejects.toThrow()
  expect(contents(b)).toEqual(before)
  remote.saved.set(key, { ...row, schema_version: 999 })
  await expect(firstSync(b.db, remote, 'receive')).rejects.toThrow('Update the app')
  expect(contents(b)).toEqual(before)
  remote.saved.set(key, row)
  await firstSync(b.db, remote, 'receive')
  expect(() => b.db.execute('DELETE FROM payments WHERE id = ?', [payment.id])).toThrow('immutable')
})

test('restoring a backup turns sync off, and older backups still restore', async () => {
  const remote = online(), a = await phone()
  const { bank, customer } = await seed(a), software = a.r.expenseCategories.list()[0]!
  const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTioAAAAASUVORK5CYII='
  a.r.customers.update(customer.id, { logo_uri: logo })
  a.r.expenseItems.create({ expense_date: '2026-12-06', description: 'Editor', bank_account_id: bank.id, amount: 500, kind: 'freelance', project_id: null, cost_treatment: null, project_amount: null, category_id: software.id })
  await firstSync(a.db, remote, 'send')
  const receivingPhone = await phone()
  try {
    await firstSync(receivingPhone.db, remote, 'receive')
    expect(receivingPhone.r.customers.getById(customer.id)?.logo_uri).toBe(logo)
  } finally {
    receivingPhone.db.close()
  }
  const backup = await makeBackup(a.db)
  expect(Object.keys(backup.tables)).not.toContain('sync_queue')
  const older24 = structuredClone(backup.tables)
  withoutTaxColumns(older24)
  const { quotations: _quotations, ...before18 } = older24, invoices = before18.invoices!.map(({ quote_stages: _stages, line_items: _items, sales_order_id: _order, ...row }) => row)
  const vendor_bills = before18.vendor_bills!.map(({ purchase_order_id: _purchase, ...row }) => row)
  const payments = before18.payments!.map(({ bonus_amount: _bonus, extra_payment_note: _note, ...row }) => row)
  await restoreBackup(a.db, { ...backup, version: 17, tables: { ...before18, invoices, vendor_bills, payments } })
  expect(a.r.customers.getById(customer.id)?.logo_uri).toBe(logo)
  const v16: typeof backup.tables = { ...before18, invoices, vendor_bills, payments, customers: backup.tables.customers!.map(({ logo_uri: _logo, ...row }) => row) }
  await restoreBackup(a.db, { ...backup, version: 16, tables: v16 })
  expect(a.r.customers.getById(customer.id)?.logo_uri).toBeNull()
  const { expense_categories: _none, ...tables } = v16
  const older = { ...tables, expense_items: tables.expense_items!.map(({ category_id: _label, for_person_id: _for, paid_by_person_id: _by, billed_amount: _billed, ...row }) => row) }
  // Version 14 has categories, but no people, money in or account checks.
  const { people: _people, money_in: _in, account_checks: _checks, ...before15 } = v16
  await restoreBackup(a.db, { ...backup, version: 14, tables: { ...before15, expense_items: before15.expense_items!.map(({ for_person_id: _for, paid_by_person_id: _by, billed_amount: _billed, ...row }) => row) } })
  expect(a.r.expenseItems.list()[0]).toMatchObject({ category_id: software.id, for_person_id: null, paid_by_person_id: null })
  for (const version of [11, 12, 13]) await restoreBackup(a.db, { ...backup, version, tables: older })
  expect(a.r.expenseItems.list()[0]).toMatchObject({ description: 'Editor', category_id: null })
  expect(a.r.expenseCategories.list()).toHaveLength(7)
  await restoreBackup(a.db, backup)
  expect(a.r.expenseItems.list()[0]!.category_id).toBe(software.id)
  expect(a.r.customers.getById(customer.id)?.logo_uri).toBe(logo)
  expect(getSyncState(a.db, 'cursor')).toBeNull()
  expect(await planFirstSync(a.db, remote)).toBe('merge')
  await firstSync(a.db, remote, 'merge')
  forgetSync(a.db)
  expect(getSyncState(a.db, 'synced_at')).toBeNull()
  expect(a.r.customers.list()).toHaveLength(1)
})

test('project details are checked, and the secret key is refused', () => {
  const id = 'abcdefghijklmnopqrst', url = `https://${id}.supabase.co`
  for (const text of [id, ` ${url}/ `, `https://supabase.com/dashboard/project/${id}/settings/api-keys`]) expect(projectUrl(text)).toBe(url)
  for (const text of ['', 'my project', `http://${id}.supabase.co`]) expect(() => projectUrl(text)).toThrow('project')
  const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=/g, '')}.y`
  expect(publishableKey(' sb_publishable_abc-1 ')).toBe('sb_publishable_abc-1')
  expect(publishableKey(jwt('anon'))).toBe(jwt('anon'))
  expect(() => publishableKey('sb_secret_abc')).toThrow('secret key')
  expect(() => publishableKey(jwt('service_role'))).toThrow('secret key')
  expect(() => publishableKey('hello')).toThrow('publishable key')
})

test('people, money in and expenses without an account reach the other phone, and the same name twice stays two people', async () => {
  const remote = online(), a = await phone()
  const { bank } = await seed(a), sam = a.r.people.create('Sam')
  a.r.expenseItems.create({ expense_date: '2026-12-06', description: 'Dinner', bank_account_id: null, paid_by_person_id: sam.id, currency: 'INR', amount: 700, kind: 'personal', project_id: null, cost_treatment: null, project_amount: null })
  a.r.moneyIn.create({ received_date: '2026-12-07', description: 'To spend', bank_account_id: bank.id, amount: 300, kind: 'held', person_id: sam.id })
  await firstSync(a.db, remote, 'send')
  const b = await phone()
  await firstSync(b.db, remote, 'receive')
  expect([...b.r.people.balances()]).toEqual([...a.r.people.balances()])
  a.r.people.create('Robin'); b.r.people.create('Robin')
  for (const one of [a, b, a]) await syncNow(one.db, remote)
  expect(a.r.people.list().map(row => row.name)).toEqual(['Robin', 'Robin (2)', 'Sam'])
  expect(b.r.people.list()).toEqual(a.r.people.list())
})

test('expense receipt files sync separately, resolve clashes and erase on delete', async () => {
  const remote = online(), a = await phone(), b = await phone()
  const { bank } = await seed(a)
  const item = a.r.expenseItems.create({ expense_date: '2026-12-06', description: 'Cable', bank_account_id: bank.id, amount: 500,
    kind: 'freelance', project_id: null, cost_treatment: null, project_amount: null })
  a.r.moneyIn.create({ received_date: '2026-12-07', description: 'Refund', bank_account_id: bank.id, amount: 100, kind: 'refund', expense_id: item.id })
  await firstSync(a.db, remote, 'send')
  await firstSync(b.db, remote, 'receive')
  const push = remote.push
  remote.push = rows => {
    if (rows.some(row => row.table_name === 'expense_receipts')) {
      expect(rows).toHaveLength(1)
      expect(rows[0]!.data).not.toHaveProperty('data')
    }
    return push(rows)
  }
  await a.r.expenseReceipts.save(item.id, pdf)
  const first = a.r.expenseReceipts.getByExpense(item.id)!
  await wait()
  await b.r.expenseReceipts.save(item.id, { ...pdf, data: 'second' })
  const second = b.r.expenseReceipts.getByExpense(item.id)!
  await syncNow(a.db, remote)
  expect((await syncNow(b.db, remote)).notes).toContain('An expense had two receipts. The newer one was kept.')
  await syncNow(a.db, remote)
  expect(a.r.expenseReceipts.data(first.id)).toBeNull()
  expect(a.r.expenseReceipts.data(second.id)).toBe('second')
  expect(remote.saved.get('expense_receipts/' + first.id)?.file).toBe('')
  expect(b.r.moneyIn.list()[0]!.expense_id).toBe(item.id)
  await wait()
  a.r.moneyIn.softDelete(a.r.moneyIn.list()[0]!.id)
  a.r.expenseItems.softDelete(item.id)
  await syncNow(a.db, remote)
  await syncNow(b.db, remote)
  expect(b.r.expenseItems.getById(item.id)).toBeNull()
  expect(b.r.expenseReceipts.data(second.id)).toBeNull()
  expect(remote.saved.get('expense_receipts/' + second.id)?.file).toBe('')
})
