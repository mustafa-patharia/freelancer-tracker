// @ts-ignore Bun provides bun:test.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { createRepositories, openDatabase, runMigrations, setDbDriver, type DbClient } from '../../data'
import { createBunSqliteDriver } from '../../data/__tests__/bunSqliteDriver'
import { planReminders, readReminders, REMINDERS, type ReminderSettings } from '..'

let db: DbClient, r: ReturnType<typeof createRepositories>
beforeEach(async () => { setDbDriver(createBunSqliteDriver()); db = openDatabase(':memory:'); await runMigrations(db); r = createRepositories(db) })
afterEach(() => { db.close(); setDbDriver(null) })
const on = { catalog: true, inventory: true, purchase_orders: true, sales_orders: true, projects: true, quotations: true, services: true, expenses: true, bills: true, people: true }
// 2 January 2027 is a Saturday.
const plan = (settings: Partial<ReminderSettings> = {}, modules = on, now = '2027-01-02T12:00') => planReminders({ repos: r, now, modules, settings: { on: true, items: {}, ...settings } })
const days = (key: string, ...rest: Parameters<typeof plan>) => plan(...rest).filter(item => item.key === key).map(item => item.at)

test('the main switch stops everything, and damaged settings read as off', () => {
  expect(plan({ on: false })).toEqual([])
  for (const saved of [null, '', '{', 'null', '{"on":"yes"}']) expect(readReminders(saved)).toMatchObject({ on: false, items: {} })
  expect(REMINDERS).toHaveLength(15)
})

test('dates, times and switches are followed, and a module that is off has no reminders', () => {
  expect(days('month-expenses')).toEqual(['2027-01-31T20:00'])
  expect(days('month-expenses', { items: { 'month-expenses': { time: '18:00' } } })).toEqual(['2027-01-31T18:00'])
  expect(days('month-expenses', { items: { 'month-expenses': { on: false } } })).toEqual([])
  expect(days('month-expenses', {}, { ...on, expenses: false })).toEqual([])
  expect(days('monthly-report')).toEqual(['2027-02-01T09:00'])
  expect(days('daily-expense')).toEqual([])
  const daily = { items: { 'daily-expense': { on: true } } }
  expect(days('daily-expense', daily)[0]).toBe('2027-01-02T21:00')
  const cash = r.bankAccounts.create({ kind: 'cash', bank_name: 'Cash', currency: 'INR' })
  r.expenseItems.create({ expense_date: '2027-01-02', description: 'Tea', bank_account_id: cash.id, amount: 100, kind: 'personal', project_id: null, cost_treatment: null, project_amount: null })
  expect(days('daily-expense', daily)[0]).toBe('2027-01-03T21:00')
  expect(days('backup')[0]).toBe('2027-01-03T18:00')
  expect(days('backup', { lastBackup: '2027-01-02' })[0]).toBe('2027-01-10T18:00')
  expect(days('tax-dates', { items: { 'tax-dates': { on: true } } })).toEqual(['2027-01-17T10:00'])
  expect(days('tax-dates', { items: { 'tax-dates': { on: true } } }, on, '2027-02-20T12:00')).toEqual(['2027-03-12T10:00', '2027-03-17T10:00'])
})

test('only what is still due is reminded, together when it falls on one day, and never with an amount', async () => {
  const bank = r.bankAccounts.create({ bank_name: 'Bank', holder: 'Me', currency: 'INR' }), customer = r.customers.create({ client_name: 'Client' })
  const invoice = (invoice_date: string, due_date: string | null) => r.invoices.create({ customer_id: customer.id, invoice_date, due_date, currency: 'INR', pay_to_bank_id: bank.id, billed_amount: 987_600, items: [{ description: 'Work', pricing: 'fixed', quantity: 1, unit: '', rate: 987_600 }] })
  const a = await invoice('2026-12-31', null)
  expect(days('unpaid-invoice')).toEqual(['2027-01-07T10:00', '2027-01-15T10:00', '2027-01-30T10:00'])
  const b = await invoice('2026-12-01', '2026-12-31'), both = plan().find(item => item.key === 'unpaid-invoice')!
  expect(both).toMatchObject({ body: '2 invoices are still unpaid.', url: '/money?section=Invoices' })
  for (const row of [a, b]) await r.payments.create({ invoice_id: row.id, bank_account_id: bank.id, date_received: '2027-01-01', status: 'Received', amount: 987_600 })
  expect(days('unpaid-invoice')).toEqual([])
  const bill = r.payables.create({ vendor: 'Host', description: 'Hosting', bill_date: '2027-01-01', due_date: '2027-01-10', currency: 'INR', amount: 987_600, kind: 'business' })
  expect(plan().filter(item => item.key === 'bill-due')).toMatchObject([{ at: '2027-01-07T09:00', url: `/bill-detail?id=${bill.id}` }, { at: '2027-01-10T09:00', body: 'Host’s bill is due today.' }])
  const good = await r.catalog.save({ name: 'Lamp', kind: 'goods', pricing: 'fixed', unit: 'units', currency: 'INR', rate: 100, minimum_stock: 5 }, undefined, 6)
  expect(days('low-stock')).toEqual([])
  await r.catalog.adjust(good.id, -2, '2027-01-02', 'Broken')
  expect(days('low-stock')[0]).toBe('2027-01-04T09:00')
  const service = r.services.create({ customer_id: customer.id, description: 'Care', currency: 'INR', service_month: '2027-01', billing_period: 'Monthly', fixed_fee: 100 })
  expect(plan().find(item => item.key === 'service-invoice')).toMatchObject({ at: '2027-01-31T11:00', url: `/service-detail?id=${service.id}` })
  const hours = { items: { 'log-hours': { on: true } } }
  expect(days('log-hours', hours).map(at => at.slice(0, 10))).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11'])
  for (const item of plan()) expect(item.body).not.toMatch(/9,?876|₹/)
  expect(plan().length).toBeLessThanOrEqual(50)
})
