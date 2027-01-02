// @ts-ignore Bun provides bun:test for repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { calculateInvoice, calculateProject, invoiceItems, invoiceProjectIds, uninvoicedFee } from '../../domain'
import { invoiceDocument, invoicePdf } from '../../pdf/invoice'
import { orderPdf } from '../../pdf/order'
import { makeBackup, restoreBackup } from '../backup'
import { createRepositories, openDatabase, runMigrations, setDbDriver, type DbClient, type TradeOrderInput } from '..'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient, repos: ReturnType<typeof createRepositories>
const day = '2026-12-05'
beforeEach(async () => {
  setDbDriver(createBunSqliteDriver())
  db = openDatabase(':memory:')
  await runMigrations(db)
  repos = createRepositories(db)
})
afterEach(() => { db.close(); setDbDriver(null) })

test('two projects and one service bill a single customer with independent project balances', async () => {
  const bank = repos.bankAccounts.create({ bank_name: 'Sample Bank', holder: 'Sample Studio', currency: 'INR' })
  const customer = repos.customers.create({ client_name: 'Sample Client' })
  const other = repos.customers.create({ client_name: 'Another Client' })
  const project = (name: string, fee: number, customer_id = customer.id) => repos.projects.create({
    name, status: 'In Progress', customer_id, fixed_fee: fee, contract_currency: 'INR',
  })
  const site = project('Website', 3_000_000), migration = project('Data migration', 500_000), unrelated = project('Different customer', 90_000, other.id)
  const addition = await repos.quotations.add({
    project_id: site.id, kind: 'additional', quote_date: day, valid_until: null, currency: 'INR',
    items: [{ id: 'access', description: 'Access controls', quantity: 1, unit: '', rate: 300_000 }], stages: [],
  }, day)
  const support = repos.services.create({ description: 'Support', customer_id: customer.id, linked_project_id: site.id,
    service_month: '2026-12', billing_period: 'Monthly', currency: 'INR', fixed_fee: 200_000 })
  const item = (description: string, rate: number) => ({ description, rate, pricing: 'fixed' as const, unit: '', quantity: 1 })
  const input = { customer_id: customer.id, pay_to_bank_id: bank.id, currency: 'INR' as const, invoice_date: day,
    billed_amount: 4_000_000, items: [
      { ...item(site.name, 3_300_000), project_id: site.id },
      { ...item(migration.name, 500_000), project_id: migration.id },
      { ...item(support.description, 200_000), service_id: support.id },
    ] }
  await expect(repos.invoices.create({ ...input, items: [{ ...item(unrelated.name, 4_000_000), project_id: unrelated.id }] })).rejects.toThrow('invoice customer')
  await expect(repos.orders.save({ kind: 'sale', customer_id: customer.id, project_id: site.id, order_date: day,
    currency: 'INR', items: [item('Equipment', 400)] })).rejects.toThrow('independently')

  const invoice = await repos.invoices.create(input)
  expect(invoice.project_id).toBeNull()
  expect(invoiceProjectIds(invoice)).toEqual([site.id, migration.id])
  expect(invoice.service_ids).toEqual([support.id])
  expect(invoice.billed_service_amount).toBe(200_000)
  expect(invoice.quote_stages).toBeNull()
  const doc = invoiceDocument({ invoice, customer, accounts: [bank], payments: [], services: [support], quotations: [addition], profile: {} })
  expect(doc.items.map(line => [line.description, line.amount.value])).toEqual([['Website', 3_300_000], ['Data migration', 500_000], ['Support', 200_000]])
  await expect(repos.quotations.undoApproval(addition.id)).rejects.toThrow('already include')
  await expect(repos.invoices.create({ ...input, items: [input.items[2]!], billed_amount: 200_000 })).rejects.toThrow('already on another invoice')
  const quoted = repos.projects.getById(site.id)!
  const before = [{ invoice, calculation: calculateInvoice(invoice, []) }]
  expect(uninvoicedFee(quoted, quoted.fixed_fee ?? null, before)).toBe(0)
  expect(() => repos.projects.update(site.id, { customer_id: other.id })).toThrow('linked')
  const payment = await repos.payments.create({ invoice_id: invoice.id, bank_account_id: bank.id, date_received: day, status: 'Received', amount: 2_000_000 })
  const paid = [{ invoice, calculation: calculateInvoice(invoice, [payment]) }]
  expect(calculateProject(quoted, paid, [payment])).toMatchObject({ received: 1_650_000, balance: 1_650_000 })
  expect(calculateProject(migration, paid, [payment])).toMatchObject({ received: 250_000, balance: 250_000 })
  await restoreBackup(db, await makeBackup(db))
  expect(invoiceItems(repos.invoices.getById(invoice.id)!)).toEqual(invoiceItems(invoice))
})

test('money above the invoice balance is recorded as an extra payment and reverses with its receipt', async () => {
  const bank = repos.bankAccounts.create({ bank_name: 'Sample Bank', holder: 'Sample Studio', currency: 'INR' })
  const customer = repos.customers.create({ client_name: 'Sample Client' })
  const invoice = await repos.invoices.create({ invoice_date: day, customer_id: customer.id, currency: 'INR', pay_to_bank_id: bank.id,
    billed_amount: 200_000, items: [{ description: 'Consultation', pricing: 'fixed', quantity: 1, unit: '', rate: 200_000 }] })
  const input = { invoice_id: invoice.id, bank_account_id: bank.id, date_received: day, status: 'Received' as const, amount: 250_000, extra_payment_note: ' Delivery ' }
  const receipt = await repos.payments.create(input)
  const after = await repos.payments.create({ ...input, amount: 10_000, extra_payment_note: null })
  expect(receipt).toMatchObject({ bonus_amount: 50_000, extra_payment_note: 'Delivery', settled_invoice_ccy: 200_000, amount: 250_000 })
  expect(after).toMatchObject({ bonus_amount: 10_000, settled_invoice_ccy: 0 })
  expect(calculateInvoice(invoice, repos.payments.listByInvoice(invoice.id))).toMatchObject({ status: 'PAID', applied: 200_000, paid_bonus: 60_000 })
  expect(() => db.execute("UPDATE payments SET bonus_amount=0 WHERE id=?", [receipt.id])).toThrow('immutable')
  const { reversal } = await repos.payments.void(after.id, 'Duplicate bonus')
  expect(reversal.bonus_amount).toBe(-10_000)
  expect(() => db.execute("UPDATE payments SET extra_payment_note='Tip' WHERE id=?", [receipt.id])).toThrow('immutable')
  expect(calculateInvoice(invoice, repos.payments.listByInvoice(invoice.id))).toMatchObject({ status: 'PAID', applied: 200_000, paid_bonus: 50_000 })
  await restoreBackup(db, await makeBackup(db))
  expect(repos.payments.getById(receipt.id)).toMatchObject({ bonus_amount: 50_000, extra_payment_note: 'Delivery' })
  await repos.payments.void(receipt.id, 'Wrong receipt')
  expect(calculateInvoice(invoice, repos.payments.listByInvoice(invoice.id))).toMatchObject({ status: 'UNPAID', paid_bonus: null, receivable: 200_000 })
})

test('only the part above the balance is extra, and a bonus planned on the invoice is not', async () => {
  const bank = repos.bankAccounts.create({ bank_name: 'Sample Bank', holder: 'Sample Studio', currency: 'INR' })
  const customer = repos.customers.create({ client_name: 'Sample Client' })
  const bill = (bonus_received: number | null) => repos.invoices.create({ invoice_date: day, customer_id: customer.id, currency: 'INR', pay_to_bank_id: bank.id,
    billed_amount: 1_000, bonus_received, items: [{ description: 'Consultation', pricing: 'fixed', quantity: 1, unit: '', rate: 1_000 }] })
  const pay = (invoice_id: string, amount: number, status: 'Received' | 'Pending' = 'Received') =>
    repos.payments.create({ invoice_id, bank_account_id: bank.id, date_received: day, status, amount, extra_payment_note: 'Tip' })

  const plain = await bill(null)
  expect(await pay(plain.id, 400)).toMatchObject({ bonus_amount: null, extra_payment_note: null, settled_invoice_ccy: 400 })
  const pending = await pay(plain.id, 800, 'Pending')
  expect(pending).toMatchObject({ bonus_amount: null, extra_payment_note: null })
  expect(await repos.payments.update(pending.id, { status: 'Received', extra_payment_note: 'Tip' }))
    .toMatchObject({ bonus_amount: 200, extra_payment_note: 'Tip', settled_invoice_ccy: 600 })

  const planned = await bill(300)
  expect(await pay(planned.id, 1_500)).toMatchObject({ bonus_amount: 200, settled_invoice_ccy: 1_300 })
  expect(calculateInvoice(planned, repos.payments.listByInvoice(planned.id))).toMatchObject({ status: 'PAID', paid_bonus: 500 })
})

test('only receiving and dispatch move order stock, including multiple lines of the same SKU', async () => {
  const stand = await repos.catalog.save({ name: 'Monitor stand', kind: 'goods', pricing: 'fixed', unit: 'units', currency: 'INR', rate: 12_500 }, undefined, 2)
  const install = await repos.catalog.save({ name: 'Installation', kind: 'service', pricing: 'hourly', unit: '', currency: 'INR', rate: 15_000 })
  const customer = repos.customers.create({ client_name: 'Northline Studio' })
  const bank = repos.bankAccounts.create({ bank_name: 'Sample Bank', holder: 'Harbor Supply', currency: 'INR' })
  const product = { catalog_id: stand.id, description: stand.name, pricing: stand.pricing, unit: stand.unit, rate: stand.rate }
  const service = { catalog_id: install.id, description: install.name, pricing: install.pricing, unit: install.unit, quantity: 1.5, rate: install.rate }
  const po = await repos.orders.save({ kind: 'purchase', supplier: 'Parts & Co', order_date: day, currency: 'INR', items: [{ ...product, rate: 8_000, quantity: 4.5 }] })
  const input: TradeOrderInput = { kind: 'sale', customer_id: customer.id, order_date: day, currency: 'INR', items: [{ ...product, quantity: 3 }, { ...product, quantity: 1 }, service] }
  const so = await repos.orders.save(input)
  await repos.orders.changeStatus(po.id, 'Confirmed')
  await repos.orders.changeStatus(so.id, 'Confirmed')
  expect(repos.catalog.getById(stand.id)?.stock).toBe(2)
  await expect(repos.orders.changeStatus(so.id, 'Completed', day)).rejects.toThrow('Check stock')
  await expect(repos.orders.save(input, so.id)).rejects.toThrow('draft')
  expect(repos.orders.getById(so.id)?.status).toBe('Confirmed')

  const billing = { invoice_date: day, customer_id: customer.id, currency: 'INR' as const, pay_to_bank_id: bank.id,
    billed_amount: 72_500, items: so.items, sales_order_id: so.id }
  const invoice = await repos.invoices.create(billing)
  expect(repos.orders.getInvoice(so.id)?.id).toBe(invoice.id)
  expect(repos.catalog.getById(stand.id)?.stock).toBe(2)
  await expect(repos.invoices.create(billing)).rejects.toThrow('already has an invoice')
  await expect(repos.orders.changeStatus(so.id, 'Cancelled')).rejects.toThrow('linked invoice')

  await repos.orders.changeStatus(po.id, 'Completed', day)
  await repos.orders.changeStatus(po.id, 'Completed', day)
  expect(repos.catalog.getById(stand.id)?.stock).toBe(6.5)
  await repos.orders.changeStatus(so.id, 'Completed', day)
  expect(repos.catalog.getById(stand.id)?.stock).toBe(2.5)
  expect(repos.catalog.getById(install.id)?.stock).toBeNull()
  expect(repos.catalog.history(stand.id).map(entry => entry.quantity).sort((a, b) => a - b)).toEqual([-3, -1, 2, 4.5])
  expect(orderPdf(po, [po.supplier!], { name: 'Harbor Supply' }).html).toContain('Parts &amp; Co')

  await restoreBackup(db, await makeBackup(db))
  expect(repos.catalog.getById(stand.id)?.stock).toBe(2.5)
  expect(repos.orders.getInvoice(so.id)?.id).toBe(invoice.id)
  await expect(repos.catalog.adjust(stand.id, -3, day, 'Cycle count')).rejects.toThrow('valid range')
  await repos.catalog.adjust(stand.id, -0.5, day, 'Cycle count')
  expect(repos.catalog.getById(stand.id)?.stock).toBe(2)
})

test('drafts can be cancelled and freeform order items need no catalog record', async () => {
  const row = await repos.orders.save({ kind: 'purchase', supplier: 'Local Fabricator', order_date: day, currency: 'AED',
    items: [{ description: 'One-off cutting', pricing: 'fixed', unit: '', quantity: 1, rate: 20_000 }] })
  expect(row.items[0]).toMatchObject({ catalog_id: null, stock_milli: null })
  expect((await repos.orders.changeStatus(row.id, 'Cancelled')).status).toBe('Cancelled')
  await expect(repos.orders.changeStatus(row.id, 'Confirmed')).rejects.toThrow('cannot change')
  expect(repos.catalog.list()).toHaveLength(0)
})

test('discounts follow sales orders into an invoice and its payment balance', async () => {
  const customer = repos.customers.create({ client_name: 'Sample Workshop' })
  const bank = repos.bankAccounts.create({ bank_name: 'Sample Bank', holder: 'Sample', currency: 'INR' })
  const catalog = await repos.catalog.save({ name: 'Brackets', kind: 'goods', currency: 'INR', pricing: 'fixed', unit: 'units', rate: 1_000 })
  const items = [
    { catalog_id: catalog.id, description: 'Brackets', pricing: 'fixed' as const, unit: 'units', quantity: 4, rate: 1_000, discount_pct: 12.5, track_stock: false },
    { description: 'ERP integration', pricing: 'hourly' as const, unit: 'hours', quantity: 2.5, rate: 2_000, discount_pct: 10 },
  ]
  const order = await repos.orders.save({ kind: 'sale', customer_id: customer.id, order_date: day, currency: 'INR', items })
  expect(order.items[0]).toMatchObject({ discount_pct: 12.5, stock_milli: null })
  expect(orderPdf(order, [customer.client_name], {}).html).toContain('12.5% discount')
  await repos.orders.changeStatus(order.id, 'Confirmed')
  await repos.orders.changeStatus(order.id, 'Completed', day)
  expect(repos.catalog.getById(catalog.id)?.stock).toBe(0)

  const input = { invoice_date: day, customer_id: customer.id, currency: 'INR' as const, pay_to_bank_id: bank.id,
    billed_amount: 8_000, items: order.items, sales_order_id: order.id }
  await expect(repos.invoices.create({ ...input, items: [{ ...order.items[0]!, discount_pct: 101 }] })).rejects.toThrow('discount')
  const invoice = await repos.invoices.create(input)
  const bill = { invoice, customer, accounts: [bank], payments: [], services: [], profile: {} }
  expect(invoiceDocument(bill).items.map(item => item.amount.value)).toEqual([3_500, 4_500])
  expect(invoiceDocument(bill).balance.value).toBe(8_000)
  expect(invoicePdf(bill).html).toContain('10% discount')
  const part = await repos.payments.create({ invoice_id: invoice.id, bank_account_id: bank.id, date_received: day, status: 'Received', amount: 3_000 })
  expect(calculateInvoice(invoice, [part]).receivable).toBe(5_000)
  const rest = await repos.payments.create({ invoice_id: invoice.id, bank_account_id: bank.id, date_received: day, status: 'Received', amount: 5_000 })
  expect(calculateInvoice(invoice, [part, rest]).status).toBe('PAID')
})

test('vendor bills can independently settle parts of a purchase order', async () => {
  const order = await repos.orders.save({ kind: 'purchase', supplier: 'Sample Hardware', order_date: day, currency: 'INR',
    items: [{ description: 'Fixtures', pricing: 'fixed', unit: 'units', quantity: 8, rate: 1_250, discount_pct: 10 }] })
  const input = { vendor: 'Sample Hardware', description: 'First delivery invoice', bill_date: day, due_date: null, currency: 'INR' as const,
    amount: 5_000, kind: 'business' as const, purchase_order_id: order.id }
  expect(() => repos.payables.create(input)).toThrow('confirmed purchase order')
  await repos.orders.changeStatus(order.id, 'Confirmed')
  const first = repos.payables.create(input)
  const second = repos.payables.create({ ...input, description: 'Final delivery invoice', amount: 4_000 })
  expect(new Set(repos.payables.listByOrder(order.id).map(bill => bill.id))).toEqual(new Set([first.id, second.id]))
  await expect(repos.orders.changeStatus(order.id, 'Cancelled')).rejects.toThrow('vendor bills')
  const bank = repos.bankAccounts.create({ bank_name: 'Sample Bank', holder: 'Sample', currency: 'INR' })
  await repos.payables.pay({ bill_id: first.id, bank_account_id: bank.id, payment_date: day, amount: 2_000 })
  expect(repos.payables.outstanding(first.id)).toBe(3_000)
  expect(repos.payables.outstanding(second.id)).toBe(4_000)
  await restoreBackup(db, await makeBackup(db))
  expect(repos.payables.listByOrder(order.id)).toHaveLength(2)
})
