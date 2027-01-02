// @ts-ignore Bun provides bun:test for running unit and repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import * as XLSX from 'xlsx'
import { calculateInvoice } from '../../domain/index'
import { openDatabase, setDbDriver, type DbClient } from '../db'
import { buildTemplate, importTables, parseDate, parseMonth, readWorkbook, TEMPLATE_SHEETS } from '../import/index'
import { runMigrations } from '../migrations/index'
import { createRepositories } from '../repositories/index'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient

beforeEach(async () => {
  setDbDriver(createBunSqliteDriver())
  db = openDatabase(':memory:')
  await runMigrations(db)
})

afterEach(() => {
  db.close()
  setDbDriver(null)
})

/** A filled template, anonymised. Sheets are written in the template's own labels. */
function sampleWorkbook(overrides: Record<string, unknown[][]> = {}): string {
  const sheets: Record<string, unknown[][]> = {
    Customers: [['Customer code', 'Client name', 'Billing email'], ['C-001', 'Northwind Studio', 'accounts@northwind.example'], ['C-002', 'Apex Retail', null]],
    Banks: [['Bank code', 'Currency', 'Account holder', 'Bank name'], ['BNK-INR', 'INR', 'Alex Morgan', 'Sample National Bank'], ['BNK-AED', 'aed', 'Alex Morgan', 'Sample Gulf Bank']],
    Projects: [['Project', 'Customer code', 'Status', 'Start date', 'Category', 'Currency', 'Agreed hours', 'Rate per hour'],
      ['Storefront rebuild', 'C-001', 'In Progress', new Date(2026, 0, 5), 'Web', 'AED', 100, '200']],
    Services: [['Service code', 'Customer code', 'Description', 'Currency', 'Service month', 'Billing period', 'Hours reserved', 'Hourly rate'],
      ['SVC-0001', 'C-002', 'Monthly support', 'INR', 'Feb 2026', 'monthly', 10, '1,500']],
    'Time logs': [['Service code', 'Work date', 'Hours'], ['SVC-0001', '12/02/2026', 4], ['SVC-0001', '2026-02-20', 3]],
    Invoices: [['Invoice no.', 'Invoice date', 'Customer code', 'Project', 'Service codes', 'Currency', 'Billed amount', 'Pay-to bank code', 'Milestone %', 'Second currency', 'Amount in second currency'],
      ['INV-0001', '2026-01-31', 'C-001', 'Storefront rebuild', null, 'AED', '4,000', 'BNK-AED', '20%', 'INR', '90,000'],
      ['INV-0002', '2026-02-28', 'C-002', null, 'SVC-0001', 'INR', 10500, 'BNK-INR', null, null, null]],
    Payments: [['Invoice no.', 'Date received', 'Received into bank code', 'Amount', 'Status'],
      ['INV-0001', '2026-02-10', 'BNK-INR', '90000', 'Received'], ['INV-0002', '2026-03-15', 'BNK-INR', 10500, 'Pending']],
    Expenses: [['Month', 'Currency', 'Personal', 'Business'], ['2026-01', 'INR', 25000, 3000], ['2026-01', 'AED', 1200, 0]],
    Settings: [['Setting', 'Value'], ['Business name', 'Alex Morgan Studio'], ['First month tracked', '2026-01'], ['Opening savings INR', '50,000']],
    Notes: [['anything'], ['not a template sheet']],
    ...overrides,
  }
  const book = XLSX.utils.book_new()
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), name)
  return XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string
}

const added = (report: Awaited<ReturnType<typeof importTables>>) =>
  Object.fromEntries(report.counts.map(sheet => [sheet.key, sheet.added]))

test('cells: dates and months people actually type', () => {
  expect(parseDate('12/02/2026')).toBe('2026-02-12')
  expect(parseDate('3 Mar 2026')).toBe('2026-03-03')
  expect(parseDate('31/02/2026')).toBeNull()
  expect(parseDate(46023)).toBe('2026-01-01')
  expect(parseMonth('Feb 2026')).toBe('2026-02')
  expect(parseMonth("Mar '26")).toBe('2026-03')
  expect(parseMonth('2026-2')).toBe('2026-02')
})

test('preview writes nothing and matches what the import then adds', async () => {
  const { tables, ignored } = readWorkbook(sampleWorkbook())
  expect(ignored).toEqual(['Notes'])
  const preview = await importTables(db, tables, false)
  expect(createRepositories(db).customers.list()).toHaveLength(0)
  expect(preview.issues).toEqual([])

  const result = await importTables(db, tables, true)
  expect(result.issues).toEqual([])
  expect(added(result)).toEqual(added(preview))
  expect(added(result)).toEqual({
    customers: 2, banks: 2, projects: 1, services: 1, timeLogs: 2, invoices: 2, payments: 2, expenses: 2, settings: 3,
  })

  const repos = createRepositories(db)
  const invoice = repos.invoices.list().find(row => row.code === 'INV-0001')!
  expect(invoice).toMatchObject({ currency: 'AED', billed_amount: 400_000, invoice_pct: 0.2, alt_currency: 'INR', alt_amount: 9_000_000 })
  const payments = repos.payments.listByInvoice(invoice.id)
  // Paid in full in the second currency.
  expect(calculateInvoice(invoice, payments).status).toBe('PAID')
  expect(repos.projects.list()[0]).toMatchObject({ start_date: '2026-01-05', contract_currency: 'AED', rate_per_hour: 20_000 })
  expect(repos.categories.list().map(row => row.name)).toContain('Web')
  expect(repos.services.list()[0]).toMatchObject({ service_month: '2026-02', billing_period: 'Monthly', hourly_rate: 150_000 })
  expect(repos.settings.getAll()).toMatchObject({ name: 'Alex Morgan Studio', first_month_tracked: '2026-01', opening_savings_INR: '5000000' })
})

test('importing the same file again adds nothing', async () => {
  const { tables } = readWorkbook(sampleWorkbook())
  await importTables(db, tables, true)
  const again = await importTables(db, tables, true)
  expect(Object.values(added(again)).every(count => count === 0)).toBe(true)
  expect(again.issues).toEqual([])
  expect(createRepositories(db).serviceTimeLogs.list()).toHaveLength(2)
})

test('bad rows are reported with their row number and the rest still imports', async () => {
  const { tables } = readWorkbook(sampleWorkbook({
    Customers: [['Customer code', 'Client name'], ['C-001', 'Northwind Studio'], ['C-003', null]],
    Payments: [['Invoice no.', 'Date received', 'Received into bank code', 'Amount', 'Status'],
      ['INV-0001', '2026-02-10', 'BNK-INR', 'ninety', 'Received'], ['INV-9999', '2026-03-01', 'BNK-INR', 10, 'Pending']],
  }))
  const report = await importTables(db, tables, true)
  expect(report.issues).toEqual([
    { sheet: 'Customers', row: 3, message: 'Client name is empty.' },
    { sheet: 'Payments', row: 2, message: 'Amount: "ninety" is not an amount.' },
    // This file has no C-002, so the service and invoice that name it cannot link.
    { sheet: 'Services', row: 2, message: 'Customer code C-002 is not in the Customers sheet or the app.' },
    { sheet: 'Time Logs', row: 2, message: 'Service code SVC-0001 is not in the Services sheet or the app.' },
    { sheet: 'Time Logs', row: 3, message: 'Service code SVC-0001 is not in the Services sheet or the app.' },
    { sheet: 'Invoices', row: 3, message: 'Customer code C-002 is not in the Customers sheet or the app. Service codes not found: SVC-0001.' },
    { sheet: 'Payments', row: 3, message: 'Invoice INV-9999 is not in the Invoices sheet or the app.' },
  ])
  expect(added(report).invoices).toBe(1)
})

test('a lone CSV is recognised by its headers', async () => {
  const csv = 'Customer code,Client name\nC-010,Solo Client\n'
  // @ts-ignore Bun provides btoa at test time; the app types have no DOM lib.
  const { tables } = readWorkbook(btoa(csv))
  expect(Object.keys(tables)).toEqual(['customers'])
  const report = await importTables(db, tables, true)
  expect(added(report)).toEqual({ customers: 1 })
})

test('the template has every sheet with its header row', () => {
  const { tables, ignored } = readWorkbook(buildTemplate())
  expect(ignored).toEqual(['Instructions'])
  expect(Object.keys(tables).sort()).toEqual(TEMPLATE_SHEETS.map(sheet => sheet.key).sort())
  expect(Object.values(tables).every(rows => rows.length === 0)).toBe(true)
})

test('new imports set independent opening balances on individual banks', async () => {
  const { tables } = readWorkbook(sampleWorkbook({
    Banks: [['Bank code', 'Currency', 'Account holder', 'Bank name', 'Opening balance'],
      ['BNK-INR', 'INR', 'Alex', 'Bank A', '10,000.25'],
      ['BNK-INR-2', 'INR', 'Alex', 'Bank B', 2000],
      ['BNK-AED', 'AED', 'Alex', 'Bank C', 3000]],
    Settings: [['Setting', 'Value'], ['Default currency', 'AED']],
  }))
  const preview = await importTables(db, tables, false)
  expect(preview.issues).toEqual([])
  expect((await importTables(db, tables, true)).issues).toEqual([])
  const r = createRepositories(db)
  expect(r.bankAccounts.list().map(bank => [bank.code, bank.opening_balance])).toEqual([
    ['BNK-AED', 300000], ['BNK-INR', 1000025], ['BNK-INR-2', 200000],
  ])
  expect(r.settings.get('home_currency')).toBe('AED')
  expect(r.settings.get('opening_savings_INR')).toBeNull()
})

test('preview runs database validations, rolls back every write, and accepts a fixed quote and undated pending receipt', async () => {
  const { tables } = readWorkbook(sampleWorkbook({
    Projects: [['Project', 'Customer code', 'Status', 'Currency', 'Fixed fee'],
      ['Website', 'C-001', 'In Progress', 'AED', 2000]],
    Invoices: [['Invoice no.', 'Invoice date', 'Customer code', 'Project', 'Currency', 'Billed amount', 'Pay-to bank code'],
      ['INV-0001', '2026-01-31', 'C-001', 'Website', 'AED', 2000, 'BNK-AED'],
      ['INV-0002', '2026-01-31', 'C-001', 'Website', 'INR', 2000, 'BNK-INR']],
    Payments: [['Invoice no.', 'Received into bank code', 'Amount', 'Status'], ['INV-0001', 'BNK-AED', 2000, 'Pending']],
  }))
  const preview = await importTables(db, tables, false)
  expect(createRepositories(db).projects.list()).toHaveLength(0)
  expect(preview.issues.some(i => i.sheet === 'Invoices' && i.message.includes('Bill it in AED'))).toBe(true)
  const applied = await importTables(db, tables, true)
  expect(applied).toEqual(preview)
  const r = createRepositories(db)
  expect(r.projects.list()[0]?.fixed_fee).toBe(200_000)
  expect(r.payments.list()[0]?.date_received).toBeNull()
})

test('review lists the records in each sheet, with what happens to every row', async () => {
  const { tables } = readWorkbook(sampleWorkbook({
    Customers: [['Customer code', 'Client name', 'Billing email'], ['C-001', 'Northwind Studio', 'accounts@northwind.example'], ['C-001', 'Northwind again', null], ['C-002', null, null]],
  }))
  const { counts } = await importTables(db, tables, false)
  const records = (key: string) => counts.find(sheet => sheet.key === key)!.records
  expect(records('customers')).toEqual([
    { row: 2, title: 'Northwind Studio', detail: 'C-001, accounts@northwind.example', status: 'added' },
    { row: 3, title: 'Northwind again', detail: 'C-001', status: 'existing' },
    { row: 4, title: 'Row 4', detail: 'C-002', status: 'skipped', message: 'Client name is empty.' },
  ])
  expect(records('projects')[0]).toMatchObject({ title: 'Storefront rebuild', detail: 'C-001, In Progress' })
  expect(records('payments')[0]!.detail).toBe('90000, BNK-INR, 2026-02-10, Received')
  expect(records('expenses')[0]!.detail).toBe('INR, Personal ₹\u00A025,000, Business ₹\u00A03,000')
  for (const sheet of counts) expect(sheet.records).toHaveLength(sheet.added + sheet.existing + sheet.skipped)
})

test('cash accounts, switches, transfers and dated expenses import once', async () => {
  const { tables, ignored } = readWorkbook(sampleWorkbook({
    'Payment Methods': [['Bank code', 'Account type', 'Currency', 'Account holder', 'Bank name', 'Show on dashboard'],
      ['BNK-AED', null, 'AED', 'Alex', 'Bank A', null], ['BNK-INR', 'Bank', 'INR', 'Alex', 'Bank B', 'No'], ['CSH-AED', 'Cash', 'AED', null, 'Cash in Hand', null]],
    Transfers: [['Transfer date', 'From bank code', 'To bank code', 'Amount sent', 'Amount received', 'Notes'],
      ['2026-03-01', 'BNK-AED', 'CSH-AED', 500, null, null], ['2026-03-01', 'BNK-AED', 'CSH-AED', 500, null, 'Same again'],
      ['2026-03-02', 'BNK-AED', 'BNK-INR', 692, 18000, 'Remittance'], ['2026-03-03', 'BNK-AED', 'BNK-INR', 10, null, null], ['2026-03-04', 'BNK-AED', 'NOPE', 10, null, null]],
    'Expenses by Date': [['Expense date', 'Description', 'Paid from bank code', 'Amount', 'Expense type', 'Category'],
      ['2026-03-05', 'Domain', 'CSH-AED', 85, 'Freelance', 'Hosting'], ['2026-03-05', 'Bus', 'CSH-AED', 70, 'personal', 'travel'], ['2026-03-05', 'Email', 'CSH-AED', 10, 'Business', 'Hosting']],
    Banks: [['nothing here']], Customers: [], Projects: [], Services: [], 'Time logs': [], Invoices: [], Payments: [], Expenses: [], Settings: [],
  }))
  expect(ignored).toEqual(['Banks', 'Notes'])
  const report = await importTables(db, tables, true)
  expect(added(report)).toEqual({ banks: 3, transfers: 3, expenseItems: 3 })
  expect(report.issues).toEqual([
    { sheet: 'Transfers', row: 5, message: 'Amount received is needed when the accounts hold different currencies.' },
    { sheet: 'Transfers', row: 6, message: 'Bank code NOPE is not in the Payment Methods sheet or the app.' },
  ])
  const r = createRepositories(db)
  expect(r.bankAccounts.list().map(row => [row.code, row.kind, row.show_on_dashboard])).toEqual([['BNK-AED', 'bank', 1], ['BNK-INR', 'bank', 0], ['CSH-AED', 'cash', 1]])
  expect(r.bankTransfers.list().find(row => row.notes === 'Remittance')).toMatchObject({ sent_amount: 69_200, received_amount: 1_800_000 })
  expect(r.expenseItems.list().map(row => [row.description, row.kind, row.currency]).sort()).toEqual([['Bus', 'personal', 'AED'], ['Domain', 'freelance', 'AED'], ['Email', 'freelance', 'AED']])
  const spentOn = new Map(r.expenseCategories.list().map(row => [row.id, row.name]))
  expect(r.expenseItems.list().map(row => spentOn.get(row.category_id!)).sort()).toEqual(['Hosting', 'Hosting', 'Travel'])
  const again = await importTables(db, tables, true)
  expect(Object.values(added(again)).every(count => count === 0)).toBe(true)
  expect(again.counts.find(sheet => sheet.key === 'transfers')!.existing).toBe(3)
})

test('an invoice can be paid by several rows in the file', async () => {
  const { tables } = readWorkbook(sampleWorkbook({
    Payments: [['Invoice no.', 'Date received', 'Received into bank code', 'Amount', 'Status'],
      ['INV-0001', '2026-02-10', 'BNK-AED', 1000, 'Received'], ['INV-0001', '2026-02-12', 'BNK-AED', 3000, 'Received'], ['INV-0001', '2026-02-13', 'BNK-AED', 5, 'Received']],
  }))
  const report = await importTables(db, tables, true)
  expect(added(report).payments).toBe(2)
  expect(report.issues).toEqual([{ sheet: 'Payments', row: 4, message: 'This invoice is already paid in full.' }])
  expect(Object.values(added(await importTables(db, tables, true))).every(count => count === 0)).toBe(true)
})

test('an account already in the app without an opening balance gets it from the file, and one that ends below zero is named', async () => {
  const r = createRepositories(db)
  r.bankAccounts.create({ code: 'BNK-AED', holder: 'Alex', bank_name: 'Bank A', currency: 'AED' })
  r.bankAccounts.create({ code: 'BNK-SET', holder: 'Alex', bank_name: 'Bank S', currency: 'AED', opening_balance: 5000 })
  const { tables } = readWorkbook(sampleWorkbook({
    'Payment Methods': [['Bank code', 'Account type', 'Currency', 'Opening balance', 'Account holder', 'Bank name'],
      ['BNK-AED', 'Bank', 'AED', 1000, 'Alex', 'Bank A'], ['BNK-SET', 'Bank', 'AED', 900, 'Alex', 'Bank S'], ['CSH-AED', 'Cash', 'AED', 0, null, 'Wallet']],
    Transfers: [['Transfer date', 'From bank code', 'To bank code', 'Amount sent'],
      ['2026-03-01', 'BNK-AED', 'CSH-AED', 1000], ['2026-03-02', 'BNK-SET', 'CSH-AED', 60]],
    Banks: [['nothing here']], Customers: [], Projects: [], Services: [], 'Time logs': [], Invoices: [], Payments: [], Expenses: [], Settings: [],
  }))
  const preview = await importTables(db, tables, false)
  expect(preview.issues).toEqual([])
  expect(preview.notes).toHaveLength(2)
  expect(preview.notes[0]).toContain('Bank A had no opening balance')
  expect(preview.notes[1]).toContain('Bank S ends below zero')
  expect(r.bankAccounts.list().find(row => row.code === 'BNK-AED')!.opening_balance).toBe(0)
  await importTables(db, tables, true)
  // A balance the person typed is never replaced.
  expect(r.bankAccounts.list().filter(row => row.kind === 'bank').map(row => [row.code, row.opening_balance])).toEqual([['BNK-AED', 100_000], ['BNK-SET', 5000]])
  expect((await importTables(db, tables, false)).notes).toHaveLength(1)
})
