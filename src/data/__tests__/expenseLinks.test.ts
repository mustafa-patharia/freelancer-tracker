// @ts-ignore Bun provides bun:test for repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import * as XLSX from 'xlsx'
import { bankLedger, calculateProjectCosts, journalBalances } from '../../domain'
import { bankMonthInsights } from '../../domain/home'
import {
  billableAmount, createRepositories, expenseOverview, expenseStandings, MIGRATIONS,
  openDatabase, runMigrations, setDbDriver, type CreateExpenseItemInput, type CreateMoneyInput, type DbClient,
} from '..'
import { readDataset } from '../assistant/datasets'
import { BACKUP_TABLES, makeBackup, resetData, restoreBackup } from '../backup'
import { importTables, readWorkbook } from '../import'
import { readBankActivity } from '../repositories/bankActivity'
import { listCashExpenses } from '../repositories/cashExpenses'
import { readMoneyJournal } from '../repositories/moneyJournal'
import { withoutTaxColumns } from './oldBackup'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient, r: ReturnType<typeof createRepositories>
beforeEach(async () => { setDbDriver(createBunSqliteDriver()); db = openDatabase(':memory:'); await runMigrations(db); r = createRepositories(db) })
afterEach(() => { db.close(); setDbDriver(null) })

const bank = (currency: 'INR' | 'USD' = 'INR') => r.bankAccounts.create({ holder: 'Alex', bank_name: 'Sample', currency, opening_balance: 1000 })
const expense = (id: string | null, patch: Partial<CreateExpenseItemInput> = {}) => r.expenseItems.create({
  expense_date: '2026-10-10', description: 'Desk', bank_account_id: id, amount: 100, kind: 'personal',
  project_id: null, cost_treatment: null, project_amount: null, ...patch,
})
const refund = (account: string, expense_id: string, patch: Partial<CreateMoneyInput> = {}) => ({
  received_date: '2026-11-01', description: 'Return', bank_account_id: account, amount: 25, kind: 'refund' as const, expense_id, ...patch,
})
const pdf = { file_name: 'sample.pdf', mime_type: 'application/pdf', data: 'JVBERg==', size: 5 }

function projectExpense(account: string, projectCurrency: 'INR' | 'USD' = 'INR') {
  const customer = r.customers.create({ client_name: 'Sample Client ' + projectCurrency })
  const project = r.projects.create({ name: 'Sample Project ' + projectCurrency, status: 'In Progress', customer_id: customer.id, contract_currency: projectCurrency })
  const item = expense(account, {
    kind: 'project', project_id: project.id, cost_treatment: 'excluded', project_amount: 80, category_id: r.expenseCategories.list()[0]!.id,
  })
  const invoiceInput = { customer_id: customer.id, project_id: project.id, invoice_date: '2026-11-10',
    currency: projectCurrency, billed_amount: 500, pay_to_bank_id: account, expense_ids: [item.id] }
  return { item, project, invoiceInput }
}

test('linked refunds validate creation, updates and expense changes', () => {
  const account = bank(), usd = bank('USD'), item = expense(account.id), person = r.people.create('Sam')
  const input = refund(account.id, item.id, { refund_of: 'business' })
  const recoverable = expense(account.id, { for_person_id: person.id })
  expect(() => r.moneyIn.create({ ...input, expense_id: recoverable.id })).toThrow('Record a repayment for a recoverable expense.')
  expect(() => r.moneyIn.create({ ...input, expense_id: 'missing' })).toThrow('Expense not found')
  expect(() => r.moneyIn.create({ ...input, kind: 'interest' })).toThrow('Only a refund')
  expect(() => r.moneyIn.create({ ...input, bank_account_id: usd.id })).toThrow('Choose an account in the same currency as the expense.')
  expect(() => r.moneyIn.create({ ...input, received_date: '2026-10-09' })).toThrow('on or after')
  const first = r.moneyIn.create(input)
  const second = r.moneyIn.create({ ...input, amount: 75 })
  expect(first.refund_of).toBe('personal')
  expect(() => r.moneyIn.create(input)).toThrow('Refunds cannot be more than the expense.')
  expect(() => r.moneyIn.update(first.id, { ...input, amount: 26 })).toThrow('Refunds cannot be more than the expense.')
  expect(r.moneyIn.update(first.id, input).amount).toBe(25)
  expect(expenseStandings(r).get(item.id)).toMatchObject({ status: 'Refunded', refunded: 100, due: 0 })
  expect(() => r.expenseItems.update(item.id, { ...item, amount: 99 })).toThrow('Refunds cannot be more than the expense.')
  expect(() => r.expenseItems.update(item.id, { ...item, bank_account_id: usd.id })).toThrow('Cannot change the currency')
  expect(() => r.expenseItems.update(item.id, { ...item, for_person_id: person.id })).toThrow('Record a repayment')
  expect(() => r.expenseItems.update(item.id, { ...item, expense_date: '2026-11-02' })).toThrow('after its first refund')
  expect(() => r.expenseItems.softDelete(item.id)).toThrow('Delete its refunds first.')
  r.expenseItems.update(item.id, { ...item, kind: 'freelance' })
  expect(r.moneyIn.getById(second.id)!.updated_at > second.updated_at).toBe(true)
  expect(r.moneyIn.list().map(row => row.refund_of)).toEqual(['business', 'business'])
  r.moneyIn.softDelete(first.id)
  r.moneyIn.softDelete(second.id)
  expect(r.expenseItems.softDelete(item.id)).toBe(true)
})

test('refunds and markup determine new billing, then the invoice keeps its snapshot', async () => {
  const account = bank(), { item, invoiceInput } = projectExpense(account.id)
  const foreign = projectExpense(account.id, 'USD').item
  expect(billableAmount(foreign, 22, 0.1)).toBe(68)
  r.moneyIn.create(refund(account.id, item.id))
  expect(expenseStandings(r).get(item.id)).toEqual({ status: 'Unbilled', refunded: 25, due: 75, dueCurrency: 'INR' })
  await expect(r.invoices.create({ ...invoiceInput, expense_markup: Infinity })).rejects.toThrow('markup')
  const invoice = await r.invoices.create({ ...invoiceInput, expense_markup: 0.1 })
  expect(invoice.reimbursement_amount).toBe(83)
  await r.expenseReceipts.save(item.id, pdf)
  expect(r.expenseReceipts.data(r.expenseReceipts.getByExpense(item.id)!.id)).toBe(pdf.data)
  r.moneyIn.create(refund(account.id, item.id, { amount: 75 }))
  expect((await r.invoices.update(invoice.id, { expense_markup: 10 })).reimbursement_amount).toBe(83)
  expect(expenseStandings(r).get(item.id)).toMatchObject({ status: 'Invoiced', refunded: 100, due: 83 })
  expect(calculateProjectCosts(500, 0, [r.expenseItems.getById(item.id)!], [], r.moneyIn.list()))
    .toMatchObject({ extra: 0, totalBillable: 583, unbilled: 0 })
  await r.invoices.update(invoice.id, { expense_ids: [] })
  expect(r.expenseItems.getById(item.id)).toMatchObject({ invoice_id: null, billed_amount: null })
  await expect(r.invoices.update(invoice.id, { expense_ids: [item.id] })).rejects.toThrow('no net project amount')
  r.moneyIn.softDelete(r.moneyIn.list().find(row => row.amount === 75)!.id)
  await r.invoices.update(invoice.id, { expense_ids: [item.id] })
  expect(await r.invoices.softDelete(invoice.id)).toBe(true)
  expect(r.expenseItems.getById(item.id)).toMatchObject({ invoice_id: null, billed_amount: null })
  const paidInvoice = await r.invoices.create(invoiceInput)
  const payment = await r.payments.create({ invoice_id: paidInvoice.id, status: 'Received', bank_account_id: account.id, amount: 500, date_received: '2026-11-11' })
  expect(expenseStandings(r).get(item.id)).toMatchObject({ status: 'Reimbursed', due: 0 })
  expect(payment.amount).toBe(500)
})

test('overview uses current standings, net cash spending and outstanding bills', async () => {
  const account = bank(), { item, invoiceInput, project } = projectExpense(account.id)
  const invoiced = expense(account.id, { kind: 'project', project_id: project.id, cost_treatment: 'excluded', amount: 50 })
  const invoice = await r.invoices.create({ ...invoiceInput, expense_ids: [invoiced.id], expense_markup: 0.2 })
  r.moneyIn.create(refund(account.id, item.id, { received_date: '2026-10-11' }))
  const business = expense(account.id, { kind: 'freelance', amount: 400 })
  r.moneyIn.create(refund(account.id, business.id, { received_date: '2026-10-12', amount: 60 }))
  expense(account.id, { amount: 200 })
  const sam = r.people.create('Sam'), robin = r.people.create('Robin')
  const older = expense(account.id, { for_person_id: sam.id, expense_date: '2026-09-01' })
  const newer = expense(account.id, { for_person_id: sam.id, expense_date: '2026-09-02' })
  const thirdParty = expense(null, { paid_by_person_id: robin.id, currency: 'INR', expense_date: '2026-09-03' })
  r.moneyIn.create({ received_date: '2026-11-02', description: 'Repayment', bank_account_id: account.id, kind: 'repayment', person_id: sam.id, amount: 125 })
  const bill = r.payables.create({ vendor: 'Sample Vendor', description: 'Software', bill_date: '2026-09-01', due_date: '2026-10-03', kind: 'business', currency: 'INR', amount: 80 })
  await r.payables.pay({ bill_id: bill.id, bank_account_id: account.id, amount: 30, payment_date: '2026-09-02' })
  const standings = expenseStandings(r)
  expect(standings.get(older.id)).toMatchObject({ status: 'Settled', due: 0 })
  expect(standings.get(newer.id)).toMatchObject({ status: 'Recoverable', due: 75 })
  expect(standings.get(thirdParty.id)).toMatchObject({ status: 'Payable', due: 100 })
  expect(standings.get(business.id)).toMatchObject({ status: 'Paid', due: 0 })
  expect(expenseOverview(db, r, 'INR', '2026-10')).toEqual({
    business: 340, personal: 200, net: 540,
    unbilled: { amount: 75, count: 1, projects: [{ project_id: project.id, amount: 75, count: 1 }] },
    invoiced: { amount: 60, invoice_ids: [invoice.id] },
    recoverable: { amount: 75, person_ids: [sam.id] },
    payable: { amount: 150, person_ids: [robin.id], bill_ids: [bill.id], next_due: '2026-10-03' },
  })
  expect(expenseOverview(db, r, 'INR', null)).toMatchObject({ business: 370, personal: 300, net: 670 })
  const cash = listCashExpenses(db)
  expect(bankMonthInsights({ bankId: account.id, month: '2026-10', currency: 'INR', payments: [], expenses: cash, projectExpenses: r.expenseItems.list(), transfers: [] }))
    .toMatchObject({ business: 340, project: 125, personal: 200 })
  const activity = readBankActivity(db, account.id).reduce((sum, row) => sum + row.change, account.opening_balance)
  expect(bankLedger(account, [], cash, []).balance).toBe(activity)
  const journal = journalBalances(readMoneyJournal(db)).filter(row => row.account === 'bank:' + account.id)
  expect(journal.reduce((sum, row) => sum + row.debit - row.credit, 0)).toBe(activity)
  expect(readDataset(db, 'spending', '2026-12-01')).toContainEqual(expect.objectContaining({
    amount: -25, category: r.expenseCategories.list().find(row => row.id === item.category_id)!.name, project: project.name,
  }))
})

test('expense receipt replacement, expense deletion and reset erase files', async () => {
  const item = expense(bank().id)
  await r.expenseReceipts.save(item.id, pdf)
  const first = r.expenseReceipts.getByExpense(item.id)!
  await r.expenseReceipts.save(item.id, { ...pdf, data: 'different' })
  const second = r.expenseReceipts.getByExpense(item.id)!
  expect(r.expenseReceipts.data(first.id)).toBeNull()
  expect(r.expenseReceipts.data(second.id)).toBe('different')
  expect(r.expenseItems.softDelete(item.id)).toBe(true)
  expect(r.expenseReceipts.getByExpense(item.id)).toBeNull()
  expect(db.execute('SELECT data FROM expense_receipts ORDER BY created_at').rows._array).toEqual([{ data: '' }, { data: '' }])
  await resetData(db)
  expect(db.execute('SELECT * FROM expense_receipts').rows.length).toBe(0)
})

test('migration and backup restore carry version 15 data forward and queue the snapshot backfill', async () => {
  const account = bank(), { item, invoiceInput } = projectExpense(account.id)
  await r.invoices.create(invoiceInput)
  const advance = r.moneyIn.create({ received_date: '2026-11-01', description: 'Advance', bank_account_id: account.id,
    amount: 40, kind: 'held', person_id: r.people.create('Sam').id })
  const backup = await makeBackup(db)
  backup.version = 15
  for (const row of backup.tables.customers!) delete row.logo_uri
  delete backup.tables.expense_receipts
  delete backup.tables.quotations
  for (const row of backup.tables.invoices!) delete row.quote_stages
  for (const row of backup.tables.invoices!) { delete row.line_items; delete row.sales_order_id }
  for (const row of backup.tables.vendor_bills!) delete row.purchase_order_id
  withoutTaxColumns(backup.tables)
  for (const row of backup.tables.payments!) { delete row.bonus_amount; delete row.extra_payment_note }
  for (const row of backup.tables.expense_items!) delete row.billed_amount
  for (const row of backup.tables.money_in!) delete row.expense_id
  const old = openDatabase(':memory:')
  try {
    old.execute('PRAGMA foreign_keys = OFF')
    for (const migration of MIGRATIONS.filter(step => step.version < 16)) migration.apply(old)
    old.execute('PRAGMA foreign_keys = ON')
    for (const table of BACKUP_TABLES.filter(table => !['expense_receipts', 'quotations', 'catalog_items', 'trade_orders', 'stock_adjustments'].includes(table))) {
      for (const row of backup.tables[table]!) {
        const columns = Object.keys(row)
        old.execute(`INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, Object.values(row))
      }
    }
    old.execute('DELETE FROM sync_queue')
    MIGRATIONS.find(step => step.version === 16)!.apply(old)
    const upgraded = createRepositories(old)
    expect(upgraded.expenseItems.getById(item.id)).toMatchObject({ billed_amount: 100, description: item.description })
    expect(upgraded.moneyIn.getById(advance.id)).toEqual({ ...advance, expense_id: null })
    expect(old.execute('SELECT table_name, row_id FROM sync_queue').rows._array).toEqual([{ table_name: 'expense_items', row_id: item.id }])
    expect(old.execute('PRAGMA foreign_key_check').rows.length).toBe(0)
  } finally { old.close() }

  await r.expenseReceipts.save(item.id, pdf)
  await restoreBackup(db, backup)
  expect(r.expenseItems.getById(item.id)).toMatchObject({ billed_amount: 100 })
  expect(r.expenseReceipts.getByExpense(item.id)).toBeNull()
  expect(r.moneyIn.getById(advance.id)).toEqual({ ...advance, expense_id: null })
})

test('old and new workbook wording import the same expense and credit classifications', async () => {
  const account = bank()
  for (const old of [true, false]) {
    const name = old ? 'Sam' : 'Robin'
    const book = XLSX.utils.book_new()
    const sheets = {
      'Expenses by Date': [
        ['Expense date', 'Description', old ? 'Paid from bank code' : 'Expense account code', 'Amount', 'Expense type', old ? 'For person' : 'Beneficiary', old ? 'Paid by person' : 'Third-party payer', 'Currency'],
        ['2026-10-01', 'Business ' + name, account.code, 12, old ? 'Freelance' : 'Business', null, null, null],
        ['2026-10-02', 'For ' + name, account.code, 5, 'Personal', name, null, null],
        ['2026-10-03', 'By ' + name, null, 3, 'Personal', null, name, 'INR'],
      ],
      [old ? 'Money In' : 'Other Credits']: [
        [old ? 'Money in date' : 'Credit date', 'Description', old ? 'Into bank code' : 'Destination account code', 'Amount', old ? 'Money in type' : 'Credit type', old ? 'From person' : 'Payer', 'Refund of'],
        ['2026-10-04', 'Advance ' + name, account.code, 10, old ? 'For Their Expenses' : 'Advance', name, null],
        ['2026-10-05', 'Refund ' + name, account.code, 4, 'Refund', null, old ? 'Freelance' : 'Business'],
      ],
    }
    for (const [sheet, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), sheet)
    const { tables } = readWorkbook(XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string)
    expect((await importTables(db, tables, true)).issues).toEqual([])
    const person = r.people.byName(name)!
    const expenses = r.expenseItems.list()
    expect(expenses.find(row => row.description === 'Business ' + name)?.kind).toBe('freelance')
    expect(expenses.find(row => row.description === 'For ' + name)?.for_person_id).toBe(person.id)
    expect(expenses.find(row => row.description === 'By ' + name)?.paid_by_person_id).toBe(person.id)
    expect(r.moneyIn.list().find(row => row.description === 'Advance ' + name)).toMatchObject({ kind: 'held', person_id: person.id })
    expect(r.moneyIn.list().find(row => row.description === 'Refund ' + name)?.refund_of).toBe('business')
  }
})
