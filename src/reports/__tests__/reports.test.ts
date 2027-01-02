// @ts-ignore Bun provides bun:test.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import * as XLSX from 'xlsx'
import { createRepositories, openDatabase, runMigrations, setDbDriver, type DbClient } from '../../data'
import { createBunSqliteDriver } from '../../data/__tests__/bunSqliteDriver'
import { readMoneyJournal } from '../../data/repositories/moneyJournal'
import { calculateInvoice, financialOverview, gstin, invoiceGst } from '../../domain'
import { buildReport, periodOf, REPORTS, reportCurrencies, reportPdf, reportWorkbook, shiftPeriod, type Report } from '..'
import { netGst } from '../tax'

let db: DbClient, r: ReturnType<typeof createRepositories>
beforeEach(async () => { setDbDriver(createBunSqliteDriver()); db = openDatabase(':memory:'); await runMigrations(db); r = createRepositories(db) })
afterEach(() => { db.close(); setDbDriver(null) })

const OWN = '27ABCDE1234F1Z5', LOCAL = '27PQRSX5678K1Z2', FAR = '29LMNOP9012Q1Z3'
const year = periodOf('year', '2026-12-10')
const report = (key: string, over: Partial<Parameters<typeof buildReport>[1]> = {}): Report => buildReport(REPORTS.find(spec => spec.key === key)!, {
  repos: r, db, currency: 'INR', accounts: r.bankAccounts.list().filter(row => row.currency === 'INR'), customerId: '', period: year, day: '2026-12-31', scope: 'INR', ...over })
const value = (of: Report, label: string) => of.summary.find(row => row.label === label)?.value

async function sample() {
  await r.settings.setMany({ tax_id: OWN, name: 'Sample Studio' })
  const bank = r.bankAccounts.create({ bank_name: 'Sample Bank', holder: 'Sample', currency: 'INR', opening_balance: 100_000 }), cash = r.bankAccounts.create({ kind: 'cash', bank_name: 'Cash', currency: 'INR' })
  const near = r.customers.create({ client_name: 'Near', tax_id: LOCAL }), far = r.customers.create({ client_name: 'Far', tax_id: FAR })
  const item = (rate: number) => ({ description: 'Design', pricing: 'fixed' as const, quantity: 1, unit: '', rate })
  const invoice = (customer_id: string, amount: number, invoice_date: string, tax = {}) => r.invoices.create({ customer_id, invoice_date, currency: 'INR', pay_to_bank_id: bank.id, billed_amount: amount, items: [item(amount)], ...tax })
  const a = await invoice(near.id, 1_180_000, '2026-10-05', { gst_rate: 18, hsn_sac: '998314', place_of_supply: '27', due_date: '2026-10-20' })
  const b = await invoice(far.id, 590_000, '2026-11-05', { gst_rate: 18, hsn_sac: '998314', place_of_supply: '29' })
  const c = await invoice(far.id, 50_000, '2026-12-01')
  // 1,00,000 of TDS is kept back, and the two together settle the invoice.
  const paid = await r.payments.create({ invoice_id: a.id, bank_account_id: bank.id, date_received: '2026-10-25', status: 'Received', amount: 1_080_000, tds_amount: 100_000 })
  const bill = r.payables.create({ vendor: 'Host Co', description: 'Hosting', bill_date: '2026-11-10', due_date: '2026-11-20', currency: 'INR', amount: 118_000, kind: 'business', gst_amount: 18_000, vendor_gstin: LOCAL })
  await r.payables.pay({ bill_id: bill.id, bank_account_id: bank.id, payment_date: '2026-11-12', amount: 59_000 })
  const tools = r.expenseItems.create({ expense_date: '2026-11-15', description: 'Editor', bank_account_id: bank.id, amount: 23_600, kind: 'freelance', project_id: null, cost_treatment: null, project_amount: null, gst_amount: 3_600, vendor_gstin: FAR })
  r.expenseItems.create({ expense_date: '2026-11-16', description: 'Lunch', bank_account_id: cash.id, amount: 5_000, kind: 'personal', project_id: null, cost_treatment: null, project_amount: null })
  return { bank, cash, near, far, a, b, c, paid, bill, tools }
}

test('months, quarters and financial years run from April', () => {
  expect(periodOf('month', '2028-02-10')).toMatchObject({ from: '2028-02-01', to: '2028-02-29', label: 'February 2028' })
  expect(periodOf('quarter', '2027-01-02')).toMatchObject({ from: '2027-01-01', to: '2027-03-31', label: 'Jan to Mar 2027' })
  expect(periodOf('year', '2027-03-31')).toMatchObject({ from: '2026-04-01', to: '2027-03-31', label: 'FY 2026-27' })
  expect(shiftPeriod(year, 1).label).toBe('FY 2027-28')
  expect(shiftPeriod(periodOf('quarter', '2027-01-02'), -1)).toMatchObject({ from: '2026-10-01', to: '2026-12-31' })
})

test('TDS settles the invoice without reaching the account, and reverses with its receipt', async () => {
  const { a, c, bank, paid } = await sample()
  expect(paid).toMatchObject({ amount: 1_080_000, tds_amount: 100_000, bonus_amount: null, settled_invoice_ccy: 1_180_000 })
  expect(calculateInvoice(a, [paid]).status).toBe('PAID')
  await expect(r.payments.create({ invoice_id: c.id, bank_account_id: bank.id, date_received: '2026-12-02', status: 'Received', amount: 1, tds_amount: 50_001 })).rejects.toThrow('balance')
  await expect(r.payments.create({ invoice_id: c.id, bank_account_id: bank.id, status: 'Pending', amount: 1, tds_amount: 1 })).rejects.toThrow('received')
  expect(() => db.execute('UPDATE payments SET tds_amount = 5 WHERE id = ?', [paid.id])).toThrow('immutable')
  const extra = await r.payments.create({ invoice_id: c.id, bank_account_id: bank.id, date_received: '2026-12-02', status: 'Received', amount: 47_000, tds_amount: 5_000 })
  expect(extra).toMatchObject({ bonus_amount: 2_000, settled_invoice_ccy: 50_000 })
  await r.payments.void(paid.id, 'Wrong')
  expect(calculateInvoice(a, r.payments.listByInvoice(a.id))).toMatchObject({ status: 'UNPAID', receivable: 1_180_000 })
  expect(value(report('tds-report'), 'TDS Deducted')).toBe(5_000)
  expect(readMoneyJournal(db).length).toBeGreaterThan(0)
})

test('money reports agree with each other and with the ledger', async () => {
  const { near } = await sample(), ledger = financialOverview(readMoneyJournal(db))[0]!
  // Sales without GST, less expenses without the GST claimed back.
  const sales = 1_820_000 - 180_000 - 90_000, costs = 118_000 + 23_600 - 21_600
  expect(report('profit-and-loss').summary.map(row => row.value)).toEqual([sales, costs, sales - costs])
  const closing = 100_000 + 1_080_000 - 59_000 - 23_600 - 5_000
  for (const key of ['cash-flow', 'account-statement']) expect(value(report(key), 'Closing Balance')).toBe(closing)
  expect(ledger.cash).toBe(closing)
  const november = { period: periodOf('month', '2026-11-01') }
  for (const key of ['cash-flow', 'account-statement']) expect(report(key, november).summary).toContainEqual({ label: 'Opening Balance', value: 1_180_000, kind: 'money' })
  expect(value(report('receivables-ageing'), 'To Collect')).toBe(640_000)
  expect(ledger.receivable).toBe(640_000)
  expect(value(report('invoice-register'), 'Balance Due')).toBe(640_000)
  expect(value(report('payables-ageing'), 'To Pay')).toBe(59_000)
  expect(ledger.payable).toBe(59_000)
  expect(value(report('receivables-ageing', { day: '2026-10-10' }), 'Not Due')).toBe(1_180_000)
  expect(report('receivables-ageing').tables[1]!.rows.map(row => row.cells[4])).toEqual(['31 to 60 Days', '0 to 30 Days'])
  expect(report('customer-statement', { customerId: near.id, ...november }).summary.map(row => row.value)).toEqual([0, 0, 0, 0])
  expect(report('customer-statement', { customerId: near.id }).summary.map(row => row.value)).toEqual([0, 1_180_000, 1_180_000, 0])
  expect(value(report('sales-by-customer'), 'Invoiced')).toBe(1_820_000)
  expect(value(report('sales-by-item'), 'Sales')).toBe(1_820_000)
  expect(value(report('expenses-by-category'), 'Net Spending')).toBe(87_600)
})

test('GST is split by state, and what was never entered is listed instead of counted as zero', async () => {
  const { a, c } = await sample(), register = report('gst-sales-register')
  expect(invoiceGst(a, '27')).toEqual({ taxable: 1_000_000, gst: 180_000, cgst: 90_000, sgst: 90_000, igst: 0 })
  expect(register.tables[0]!.total!.slice(7)).toEqual([1_500_000, 90_000, 90_000, 90_000, 1_770_000])
  expect(value(register, 'GST Not Entered')).toBe('1 Invoice')
  const summary = report('gst-summary')
  // IGST credit 3,600 goes on IGST first, then CGST and SGST use their own 9,000 each.
  expect(value(summary, 'GST Paid on Purchases')).toBe(21_600)
  expect(value(summary, 'Net GST Payable')).toBe(270_000 - 21_600)
  await r.invoices.setTax(c.id, { gst_rate: 0 })
  expect(value(report('gst-sales-register'), 'GST Not Entered')).toBeUndefined()
  r.settings.set('tax_id', 'ABCDE1234F')
  expect(report('gst-sales-register').tables[0]!.total!.slice(7)).toEqual([1_550_000, 270_000, null, null, null, 1_820_000])
  expect(gstin('27abcde1234f1z5')).toBe(OWN)
  for (const wrong of ['99ABCDE1234F1Z5', 'ABCDE1234F', '', null]) expect(gstin(wrong)).toBeNull()
  await expect(r.invoices.setTax(c.id, { due_date: '2026-11-30' })).rejects.toThrow('due date')
  await expect(r.invoices.setTax(c.id, { hsn_sac: 'abc' })).rejects.toThrow('HSN')
})

test('CGST and SGST credit never pay each other, and unused credit carries forward', () => {
  expect(netGst({ cgst: 100, sgst: 100, igst: 0 }, { cgst: 150, sgst: 0, igst: 0 })).toEqual({ payable: { cgst: 0, sgst: 100, igst: 0 }, total: 100, carried: 50 })
  expect(netGst({ cgst: 100, sgst: 100, igst: 50 }, { cgst: 20, sgst: 40, igst: 120 })).toEqual({ payable: { cgst: 10, sgst: 60, igst: 0 }, total: 70, carried: 0 })
  expect(netGst({ cgst: 0, sgst: 0, igst: 100 }, { cgst: 60, sgst: 60, igst: 0 })).toEqual({ payable: { cgst: 0, sgst: 0, igst: 0 }, total: 0, carried: 20 })
})

test('the income tax summary counts money received and paid in the year, with TDS and without GST', async () => {
  await sample()
  const tax = report('income-tax-summary'), costs = 59_000 - 9_000 + 23_600 - 3_600
  expect(value(tax, 'Receipts')).toBe(1_000_000)
  expect(value(tax, 'Business Expenses')).toBe(costs)
  expect(value(tax, 'Net Income')).toBe(1_000_000 - costs)
  expect(value(tax, 'TDS Already Deducted')).toBe(100_000)
})

test('stock, orders, work and people reports', async () => {
  const { far, bank } = await sample()
  const good = await r.catalog.save({ name: 'Lamp', kind: 'goods', pricing: 'fixed', unit: 'units', currency: 'INR', rate: 5_000, minimum_stock: 8 })
  const line = (quantity: number, rate: number) => ({ description: 'Lamp', pricing: 'fixed' as const, unit: 'units', quantity, rate, catalog_id: good.id })
  const buy = await r.orders.save({ kind: 'purchase', supplier: 'Lamp Co', order_date: '2026-11-01', currency: 'INR', items: [line(10, 3_000)] })
  await r.orders.changeStatus(buy.id, 'Confirmed'); await r.orders.changeStatus(buy.id, 'Completed', '2026-11-02')
  const sell = await r.orders.save({ kind: 'sale', customer_id: far.id, order_date: '2026-11-10', currency: 'INR', items: [line(4, 5_000)] })
  await r.orders.changeStatus(sell.id, 'Confirmed'); await r.orders.changeStatus(sell.id, 'Completed', '2026-11-11')
  expect(report('stock-summary').summary.map(row => row.value)).toEqual([1, 1, 18_000])
  expect(value(report('stock-summary', { day: '2026-11-05' }), 'Stock Value')).toBe(30_000)
  expect(report('stock-movement', { period: periodOf('month', '2026-12-01') }).tables[0]!.rows[0]!.cells).toEqual(['Lamp', 'units', 6, 0, 0, 6])
  expect(value(report('sales-order-report'), 'Ordered')).toBe(20_000)
  expect(value(report('purchase-order-report'), 'Ordered')).toBe(30_000)
  const project = r.projects.create({ name: 'Site', status: 'In Progress', customer_id: far.id, fixed_fee: 200_000, contract_currency: 'INR' })
  r.expenseItems.create({ expense_date: '2026-11-20', description: 'Fonts', bank_account_id: bank.id, amount: 10_000, kind: 'project', project_id: project.id, cost_treatment: 'excluded', project_amount: null })
  expect(value(report('project-profitability'), 'Profit So Far')).toBe(-10_000)
  expect(report('project-billing-status').summary.map(row => row.value)).toEqual([200_000, 200_000, 0, 200_000])
  expect(value(report('unbilled-expenses'), 'To Invoice')).toBe(10_000)
  const service = r.services.create({ customer_id: far.id, description: 'Care', currency: 'INR', service_month: '2026-11', billing_period: 'Monthly', hours_reserved: 10, hourly_rate: 1_000, excess_hourly_rate: 1_500 })
  for (const hours of [0.1, 0.2, 11]) r.serviceTimeLogs.create({ service_id: service.id, work_date: '2026-11-21', hours })
  expect(value(report('time-report'), 'Hours')).toBe(11.3)
  expect(report('retainer-usage').tables[0]!.rows[0]!.cells.slice(3)).toEqual([10, 11.3, 0, 1.3, 11_950])
  const sam = r.people.create('Sam')
  r.expenseItems.create({ expense_date: '2026-12-05', description: 'Ticket', bank_account_id: bank.id, amount: 700, kind: 'personal', project_id: null, cost_treatment: null, project_amount: null, for_person_id: sam.id })
  expect(value(report('people-balances'), 'Owed to You')).toBe(700)
  expect(value(report('people-balances', { day: '2026-12-01' }), 'Owed to You')).toBe(0)
})

test('every report opens empty and filled, its rows match its columns, and both exports are written', async () => {
  for (const round of ['empty', 'filled']) {
    if (round === 'filled') await sample()
    for (const spec of REPORTS) {
      const made = report(spec.key, { customerId: r.customers.list()[0]?.id ?? '' })
      for (const table of made.tables) for (const cells of [...table.rows.map(row => row.cells), ...(table.total ? [table.total] : [])]) expect([spec.key, table.title, cells.length]).toEqual([spec.key, table.title, table.columns.length])
      const pdf = reportPdf(made, r.settings.getAll()), sheet = reportWorkbook(made)
      expect(pdf.html).toContain(spec.title)
      expect(pdf.html).not.toMatch(/NaN|undefined|Infinity/)
      expect(pdf.fileName).toMatch(/^[\w.-]+\.pdf$/)
      expect(XLSX.read(sheet.base64, { type: 'base64' }).SheetNames[0]).toBe('Summary')
    }
  }
  expect(REPORTS).toHaveLength(28)
  expect(reportCurrencies(r)).toEqual(['INR'])
  const book = XLSX.read(reportWorkbook(report('invoice-register')).base64, { type: 'base64', cellNF: true }), sheet = book.Sheets.Invoices!
  expect(sheet.F2).toMatchObject({ t: 'n', v: 11_800 })
  expect(XLSX.SSF.format('yyyy-mm-dd', sheet.A2!.v as number)).toBe('2026-10-05')
})
