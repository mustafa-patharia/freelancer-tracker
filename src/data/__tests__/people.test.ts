// @ts-ignore Bun provides bun:test for repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import * as XLSX from 'xlsx'
import { accountReport, bankLedger, calculateMonthlyReport, financialOverview, journalBalances } from '../../domain'
import { bankMonthInsights } from '../../domain/home'
import { createRepositories, openDatabase, runMigrations, setDbDriver, type DbClient } from '..'
import { readDataset } from '../assistant/datasets'
import { makeBackup, restoreBackup } from '../backup'
import { accountBalances } from '../cover'
import { importTables, readWorkbook } from '../import/index'
import { MIGRATIONS } from '../migrations'
import { balanceOn, checkAccount } from '../reconcile'
import { readBankActivity } from '../repositories/bankActivity'
import { listCashExpenses } from '../repositories/cashExpenses'
import { readMoneyJournal } from '../repositories/moneyJournal'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient, r: ReturnType<typeof createRepositories>
beforeEach(async () => { setDbDriver(createBunSqliteDriver()); db = openDatabase(':memory:'); await runMigrations(db); r = createRepositories(db) })
afterEach(() => { db.close(); setDbDriver(null) })

const account = (opening_balance = 10_000_000, extra = {}) => r.bankAccounts.create({ holder: 'Alex', bank_name: 'Sample Bank', currency: 'INR', opening_balance, ...extra })
const spend = (bank_account_id: string | null, amount: number, extra = {}) =>
  r.expenseItems.create({ expense_date: '2026-10-22', description: 'Item', bank_account_id, amount, kind: 'personal', project_id: null, cost_treatment: null, project_amount: null, ...extra })
/** Everything a screen shows about one account, read every way the app reads it. All of them must agree. */
function state(bankId: string, personId?: string) {
  const bank = r.bankAccounts.getById(bankId)!, spent = listCashExpenses(db), paid = r.payments.list(), moved = r.bankTransfers.list()
  const { balance } = bankLedger(bank, paid, spent, moved), report = accountReport([bank], paid, spent, moved)
  const months = calculateMonthlyReport('2026-10', '2026-12', bank.currency, bank.opening_balance, paid, spent.filter(row => row.bank_account_id === bankId))
  expect(report.balance).toBe(balance)
  expect(months.at(-1)!.savings_balance).toBe(balance - report.incoming + report.outgoing)
  expect(accountBalances(db, r).get(bankId)).toBe(balance)
  expect(bank.opening_balance + readBankActivity(db, bankId).reduce((sum, row) => sum + row.change, 0)).toBe(balance)
  const journal = journalBalances(readMoneyJournal(db)), net = (name: string) => journal.filter(line => line.account === name).reduce((sum, line) => sum + line.debit - line.credit, 0)
  expect(net('bank:' + bankId)).toBe(balance)
  const owes = personId ? r.people.balances().get(personId)?.INR ?? 0 : 0
  if (personId) expect(net('person:' + personId)).toBe(owes)
  const everything = calculateMonthlyReport('2026-10', '2026-12', bank.currency, 0, paid, spent)
  return { balance, income: everything.reduce((sum, row) => sum + row.income, 0), spending: everything.reduce((sum, row) => sum + row.expenses, 0), owes }
}

test('paying for someone, them paying for you, and settling the rest', () => {
  const bank = account(), sam = r.people.create('Sam')
  spend(bank.id, 4_500_000, { for_person_id: sam.id })
  expect(state(bank.id, sam.id)).toEqual({ balance: 5_500_000, income: 0, spending: 0, owes: 4_500_000 })
  spend(null, 1_075_000, { paid_by_person_id: sam.id, currency: 'INR' })
  expect(state(bank.id, sam.id)).toEqual({ balance: 5_500_000, income: 0, spending: 1_075_000, owes: 3_425_000 })
  r.moneyIn.create({ received_date: '2026-12-06', description: 'Settled', bank_account_id: bank.id, amount: 3_425_000, kind: 'repayment', person_id: sam.id })
  expect(state(bank.id, sam.id)).toEqual({ balance: 8_925_000, income: 0, spending: 1_075_000, owes: 0 })
  expect(r.people.balances().get(sam.id)).toEqual({})
  expect(r.people.activity(sam.id).map(row => row.change)).toEqual([-3_425_000, -1_075_000, 4_500_000])
  expect(readDataset(db, 'spending', '2026-12-25')).toMatchObject([{ amount: 1_075_000, account: null, paid_by: 'Sam' }])
  expect(readDataset(db, 'people', '2026-12-25')).toEqual([])
  expect(r.people.canDelete(sam.id)).toBe(false)
  expect(() => r.people.softDelete(sam.id)).toThrow('has records')
  expect(r.bankAccounts.canDelete(account(0, { currency: 'AED' }).id)).toBe(true)
})

test('money for a parent, refunds, interest and cash withdrawals', () => {
  const bank = account(), cash = r.bankAccounts.create({ kind: 'cash', bank_name: 'Wallet', currency: 'INR' }), parent = r.people.create('Robin')
  const add = (kind: 'refund' | 'held' | 'interest' | 'other', amount: number, extra = {}) =>
    r.moneyIn.create({ received_date: '2026-12-10', description: kind, bank_account_id: bank.id, amount, kind, ...extra })
  add('held', 500_000, { person_id: parent.id })
  expect(state(bank.id, parent.id)).toEqual({ balance: 10_500_000, income: 0, spending: 0, owes: -500_000 })
  expect(readDataset(db, 'people', '2026-12-25')).toEqual([{ name: 'Robin', direction: 'Payable', currency: 'INR', amount: 500_000 }])
  spend(bank.id, 500_000, { for_person_id: parent.id })
  expect(state(bank.id, parent.id)).toEqual({ balance: 10_000_000, income: 0, spending: 0, owes: 0 })

  spend(bank.id, 100_000, { expense_date: '2026-12-09' })
  const refund = add('refund', 27_700)
  expect(refund).toMatchObject({ refund_of: 'personal', currency: 'INR', person_id: null })
  expect(state(bank.id)).toEqual({ balance: 9_927_700, income: 0, spending: 72_300, owes: 0 })
  add('interest', 10_000)
  expect(state(bank.id)).toEqual({ balance: 9_937_700, income: 10_000, spending: 72_300, owes: 0 })

  r.bankTransfers.create({ from_bank_id: bank.id, to_bank_id: cash.id, sent_amount: 900_000, exchange_rate: 1, rate_source: 'manual', transfer_date: '2026-12-11' })
  expect(state(cash.id)).toMatchObject({ balance: 900_000, income: 10_000, spending: 72_300 })
  expect(financialOverview(readMoneyJournal(db))[0]).toMatchObject({ cash: 9_937_700, receivable: 0 })
  expect(bankMonthInsights({ bankId: bank.id, month: '2026-12', currency: 'INR', payments: [], expenses: listCashExpenses(db), projectExpenses: r.expenseItems.list(), transfers: r.bankTransfers.list() }))
    .toMatchObject({ personal: 72_300, income: 10_000, others: 500_000, outgoing: 900_000, cashChange: 10_000 - 72_300 + 500_000 - 900_000 })

  expect(r.moneyIn.update(refund.id, { ...refund, kind: 'other' })).toMatchObject({ kind: 'other', refund_of: null })
  expect(state(bank.id)).toMatchObject({ income: 37_700, spending: 100_000 })
  r.moneyIn.softDelete(refund.id)
  expect(state(bank.id)).toMatchObject({ balance: 9_010_000, income: 10_000 })
  expect(() => add('held', 100)).toThrow('Choose who')
  expect(() => r.moneyIn.create({ received_date: '2026-02-31', description: 'x', bank_account_id: bank.id, amount: 1, kind: 'other' })).toThrow('valid date')
})

test('an expense has one payer, and only a personal one can be for someone else', () => {
  const bank = account(), sam = r.people.create(' Sam ')
  expect(sam.name).toBe('Sam')
  expect(() => r.people.create('sam')).toThrow('already in your list')
  expect(() => spend(bank.id, 100, { for_person_id: sam.id, paid_by_person_id: sam.id })).toThrow('only be your own')
  expect(() => spend(bank.id, 100, { for_person_id: sam.id, kind: 'freelance' })).toThrow('not a business')
  expect(() => spend(null, 100)).toThrow()
  expect(() => spend(null, 100, { paid_by_person_id: sam.id })).toThrow('Choose the currency')
  // Changing who paid drops the account, and changing it back asks for one again.
  const item = spend(bank.id, 100)
  expect(r.expenseItems.update(item.id, { ...item, paid_by_person_id: sam.id })).toMatchObject({ bank_account_id: null, currency: 'INR' })
  expect(r.expenseItems.update(item.id, { ...item, paid_by_person_id: null })).toMatchObject({ bank_account_id: bank.id, paid_by_person_id: null })
})

test('checking an account records missing spending once, and never a negative expense', async () => {
  const bank = account(11_278_142)
  const check = (date: string, actual: number, spendIt = true) => checkAccount(db, { bankId: bank.id, date, actual, ...(spendIt ? { spend: { description: 'Personal spending' } } : {}) })
  const first = await check('2026-12-24', 9_334_486)
  expect(first).toMatchObject({ tracker_balance: 11_278_142, actual_balance: 9_334_486 })
  expect(r.expenseItems.getById(first.expense_id!)).toMatchObject({ amount: 1_943_656, kind: 'personal', expense_date: '2026-12-24' })
  expect(state(bank.id).balance).toBe(9_334_486)
  expect((await check('2026-12-24', 9_334_486, false)).tracker_balance).toBe(9_334_486)

  // The bank holds more than the tracker: money in is missing.
  await expect(check('2026-12-25', 9_400_000)).rejects.toThrow('no unrecorded spending')
  expect(await check('2026-12-25', 9_400_000, false)).toMatchObject({ expense_id: null })
  expect(r.expenseItems.list()).toHaveLength(1)

  // A balance on a day leaves out what came later, and a monthly total counts from the last day of its month.
  r.expenses.create({ month: '2026-12', currency: 'INR', personal: 1_000, business: 0, bank_account_id: bank.id })
  expect([balanceOn(db, bank.id, '2026-12-23'), balanceOn(db, bank.id, '2026-12-30'), balanceOn(db, bank.id, '2026-12-31')]).toEqual([11_278_142, 9_334_486, 9_333_486])
  // Spending before money that is already used would take the account below zero today.
  spend(bank.id, 9_333_486, { expense_date: '2026-12-31' })
  await expect(check('2026-12-30', 9_000_000)).rejects.toThrow('Later records already use this money')
  expect(r.accountChecks.list(bank.id)).toHaveLength(3)
})

test('people, money in and checks survive a backup', async () => {
  const bank = account(), sam = r.people.create('Sam')
  spend(bank.id, 5_000, { for_person_id: sam.id })
  spend(null, 700, { paid_by_person_id: sam.id, currency: 'INR' })
  r.moneyIn.create({ received_date: '2026-12-01', description: 'Back', bank_account_id: bank.id, amount: 2_000, kind: 'repayment', person_id: sam.id })
  await checkAccount(db, { bankId: bank.id, date: '2026-12-02', actual: 9_990_000, spend: { description: 'Personal' } })
  const before = state(bank.id, sam.id)
  expect(before.owes).toBe(2_300)
  await restoreBackup(db, JSON.parse(JSON.stringify(await makeBackup(db))))
  expect(state(bank.id, sam.id)).toEqual(before)
  expect(r.accountChecks.list(bank.id)).toHaveLength(1)
})

test('a file brings in people, money in, usual accounts and the account of a monthly total, once', async () => {
  const sheets: Record<string, unknown[][]> = {
    'Payment Methods': [['Bank code', 'Currency', 'Account holder', 'Bank name', 'Opening balance'], ['BNK-1', 'INR', 'Alex', 'Sample Bank', 1000]],
    'Expenses by Date': [['Expense date', 'Description', 'Paid from bank code', 'Amount', 'Expense type', 'For person', 'Paid by person', 'Currency'],
      ['2026-10-22', 'Phone for Sam', 'BNK-1', 450, 'Personal', 'Sam', null, null], ['2026-10-23', 'Dinner', null, 107.5, 'Personal', null, 'sam', 'INR'],
      ['2026-10-24', 'Nobody paid', null, 5, 'Personal', null, null, null]],
    'Money In': [['Money in date', 'Description', 'Into bank code', 'Amount', 'Money in type', 'From person'],
      ['2026-12-06', 'Sam settled', 'BNK-1', 342.5, 'Repayment', 'Sam'], ['2026-12-07', 'Interest', 'BNK-1', 1, 'interest or cashback', null], ['2026-12-08', 'From whom', 'BNK-1', 1, 'Repayment', null]],
    Expenses: [['Month', 'Currency', 'Personal', 'Paid from bank code'], ['2026-10', 'INR', 100, 'BNK-1']],
    Settings: [['Setting', 'Value'], ['Usual INR account code', 'BNK-1'], ['Usual AED account code', 'BNK-1']],
  }
  const book = XLSX.utils.book_new()
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name)
  const { tables } = readWorkbook(XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string)
  const report = await importTables(db, tables, true)
  expect(report.issues.map(issue => [issue.sheet, issue.message.slice(0, 22)])).toEqual([['Expenses by Date', 'Expense account code i'], ['Other Credits', 'Choose who gave you th'], ['Settings', '"BNK-1" is not a valid']])
  const bank = r.bankAccounts.list()[0]!, sam = r.people.list()
  expect(sam.map(row => row.name)).toEqual(['Sam'])
  expect(state(bank.id, sam[0]!.id)).toEqual({ balance: 79_350, income: 100, spending: 20_750, owes: 0 })
  expect(r.settings.get('default_account_INR')).toBe(bank.id)
  const again = await importTables(db, tables, true)
  expect(again.counts.reduce((sum, sheet) => sum + sheet.added, 0)).toBe(0)
})

test('the update to people keeps every earlier expense as it was, and still queues changes for sync', async () => {
  const old = openDatabase(':memory:')
  try {
    old.execute('PRAGMA foreign_keys = OFF')
    for (const step of MIGRATIONS.filter(item => item.version < 15)) await step.apply(old)
    const at = '2026-10-01T00:00:00Z'
    old.execute("INSERT INTO bank_accounts (id, code, currency, holder, bank_name, opening_balance, created_at, updated_at) VALUES ('b', 'BNK-1', 'INR', 'Alex', 'Sample', 900, ?, ?)", [at, at])
    for (const id of ['e1', 'e2']) old.execute("INSERT INTO expense_items (id, expense_date, description, bank_account_id, currency, amount, kind, created_at, updated_at, deleted_at) VALUES (?, '2026-10-02', 'Desk', 'b', 'INR', 300, 'freelance', ?, ?, ?)", [id, at, at, id === 'e2' ? at : null])
    const before = old.execute('SELECT * FROM expense_items ORDER BY id').rows._array.map(row => ({ ...row }))
    await MIGRATIONS.find(step => step.version === 15)!.apply(old)
    expect(old.execute('SELECT * FROM expense_items ORDER BY id').rows._array.map(row => ({ ...row }))).toEqual(before.map(row => ({ ...row, for_person_id: null, paid_by_person_id: null })))
    for (const step of MIGRATIONS.filter(item => item.version > 15)) step.apply(old)
    old.execute('DELETE FROM sync_queue')
    const repos = createRepositories(old)
    expect(accountBalances(old, repos).get('b')).toBe(600)
    repos.people.create('Sam')
    repos.expenseItems.softDelete('e1')
    expect(old.execute<{ table_name: string }>('SELECT table_name FROM sync_queue ORDER BY table_name').rows._array.map(row => row.table_name)).toEqual(['expense_items', 'people'])
  } finally { old.close() }
})
