// @ts-ignore Bun provides bun:test for repository tests.
import { expect, test } from 'bun:test'
import { accountReport, bankLedger, calculateMonthlyReport, shortOf, transferReceipt } from '../../domain'
import { createRepositories, openDatabase, runMigrations, setDbDriver } from '..'
import { accountBalances, saveCovered } from '../cover'
import { withoutTaxColumns } from './oldBackup'
import { createBunSqliteDriver } from './bunSqliteDriver'

test('bank ledger distinguishes equal-currency accounts, expenses, and transfer sides', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const source = r.bankAccounts.create({ holder: 'Alex', bank_name: 'A', currency: 'INR', opening_balance: 100000 })
    const dest = r.bankAccounts.create({ holder: 'Alex', bank_name: 'B', currency: 'INR', show_on_dashboard: 0 })
    const fx = r.bankAccounts.create({ holder: 'Alex', bank_name: 'C', currency: 'AED' })
    expect(source.show_on_dashboard).toBe(1)
    expect(dest.show_on_dashboard).toBe(0)
    const transfer = r.bankTransfers.create({ from_bank_id: source.id, to_bank_id: dest.id,
      sent_amount: 40000, exchange_rate: 9, rate_source: 'manual', transfer_date: '2026-12-20' })
    expect(transfer.received_amount).toBe(40000)
    expect(transfer.exchange_rate).toBe(1)
    expect(transfer.rate_source).toBe('same_currency')
    const crossed = r.bankTransfers.create({ from_bank_id: dest.id, to_bank_id: fx.id,
      sent_amount: 25000, exchange_rate: .04455, rate_source: 'api', rate_date: '2026-12-21', transfer_date: '2026-12-21' })
    expect(crossed.received_amount).toBe(1114)
    expect(crossed.rate_date).toBe('2026-12-21')
    r.expenses.create({ bank_account_id: source.id, currency: 'INR', month: '2026-12', business: 2000, personal: 1000 })
    r.expenses.create({ bank_account_id: dest.id, currency: 'INR', month: '2026-12', business: 0, personal: 500 })
    r.expenses.create({ currency: 'INR', month: '2026-12', business: 100, personal: 200 })
    const expenses = r.expenses.list()
    const transfers = r.bankTransfers.list()
    expect(bankLedger(source, [], expenses, transfers)).toMatchObject({ balance: 57000, received: 0, spent: 3000, outgoing: 40000 })
    expect(bankLedger(dest, [], expenses, transfers)).toMatchObject({ balance: 14500, incoming: 40000, outgoing: 25000 })
    expect(bankLedger(fx, [], expenses, transfers)).toMatchObject({ balance: 1114, received: 0, spent: 0 })
    // The same currency in two accounts stays apart, and spending with no account is in neither.
    expect(accountReport([source], [], expenses, transfers)).toEqual({ opening: 100000, received: 0, income: 0, business: 2000, personal: 1000, from_others: 0, for_others: 0, incoming: 0, outgoing: 40000, balance: 57000,
      months: [{ month: '2026-12', received: 0, income: 0, business: 2000, personal: 1000, from_others: 0, for_others: 0, incoming: 0, outgoing: 40000, change: -43000, closing: 57000 }] })
    expect(accountReport([dest], [], expenses, transfers)).toMatchObject({ business: 0, personal: 500, incoming: 40000, outgoing: 25000, balance: 14500 })
    expect(accountReport([fx], [], expenses, transfers)).toMatchObject({ incoming: 1114, balance: 1114 })
    // Together, the 40,000 moved between the two is neither in nor out; the 25,000 sent to the AED account is out.
    expect(accountReport([source, dest], [], expenses, transfers)).toMatchObject({ opening: 100000, business: 2000, personal: 1500, incoming: 0, outgoing: 25000, balance: 57000 + 14500 })
    expect(() => accountReport([source, fx], [], expenses, transfers)).toThrow('different currencies')
    const report = calculateMonthlyReport('2026-12', '2026-12','INR', 0, [], expenses)[0]!
    expect(report.expenses).toBe(3800)
    expect(() => r.expenses.create({ bank_account_id: fx.id, currency: 'INR', month: '2026-12', business: 1, personal: 0 })).toThrow('expense currency')
    expect(() => r.bankAccounts.update(source.id, { currency: 'AED' })).toThrow('Currency cannot be changed')
    expect(r.bankAccounts.canDelete(dest.id)).toBe(false)
    expect(() => r.bankTransfers.create({ from_bank_id: source.id, to_bank_id: source.id,
      sent_amount: 1, exchange_rate: 1, rate_source: 'manual', transfer_date: '2026-12-20' })).toThrow('different accounts')
    expect(() => r.bankTransfers.create({ from_bank_id: source.id, to_bank_id: fx.id,
      sent_amount: 1, exchange_rate: 0, rate_source: 'manual', transfer_date: '2026-12-20' })).toThrow()
    // An account can only send what it holds: 57,000 is left here, and nothing was ever in the empty one.
    const send = (from: string, to: string, sent_amount: number) => r.bankTransfers.create({ from_bank_id: from, to_bank_id: to, sent_amount, exchange_rate: 1, rate_source: 'manual', transfer_date: '2026-12-22' })
    const empty = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Empty', currency: 'INR' })
    expect(() => send(empty.id, source.id, 1)).toThrow('no money to transfer')
    expect(() => send(source.id, dest.id, 57001)).toThrow('has only')
    r.bankTransfers.softDelete(send(source.id, dest.id, 57000).id)
    r.bankTransfers.softDelete(crossed.id)
    expect(bankLedger(fx, [], expenses, r.bankTransfers.list()).balance).toBe(0)
    expect(r.bankTransfers.getById(crossed.id)).toBeNull()
    expect(db.execute('PRAGMA foreign_key_check').rows.length).toBe(0)
  } finally { db.close(); setDbDriver(null) }
})

test('transfer rounding preserves real INR paise instead of rounding to a rupee', () => {
  expect(transferReceipt(100, 23.456)).toBe(2346)
  expect(() => transferReceipt(0, 1)).toThrow()
  expect(() => transferReceipt(1, 0.0001)).toThrow()
  expect(() => transferReceipt(Number.MAX_SAFE_INTEGER, 2)).toThrow()
})

import { journalBalances } from '../../domain'
import { readMoneyJournal } from '../repositories/moneyJournal'
import { listCashExpenses } from '../repositories/cashExpenses'

test('receivables, bills, partial payables and FX transfers reconcile with bank balances', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const inr = r.bankAccounts.create({ holder: 'Alex', bank_name: 'A', currency: 'INR', opening_balance: 50000 })
    const aed = r.bankAccounts.create({ holder: 'Alex', bank_name: 'B', currency: 'AED' })
    const customer = r.customers.create({ client_name: 'Sample customer' })
    const project = r.projects.create({ name: 'Test', status: 'In Progress', customer_id: customer.id, agreed_hours: 10, rate_per_hour: 10000, contract_currency: 'INR' })
    const invoice = await r.invoices.create({ customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-01',
      currency: 'INR', billed_amount: 100000, pay_to_bank_id: aed.id, alt_currency: 'AED', alt_amount: 4000 })
    const net = (account: string, currency: string) => {
      const line = journalBalances(readMoneyJournal(db)).find(line => line.account === account && line.currency === currency)
      return (line?.debit ?? 0) - (line?.credit ?? 0)
    }
    expect(net('receivables', 'INR')).toBe(100000)
    const receipt = await r.payments.create({ invoice_id: invoice.id, bank_account_id: aed.id, amount: 3000, status: 'Received', date_received: '2026-12-02' })
    expect(net('receivables', 'INR')).toBe(25000)
    expect(net('bank:' + aed.id, 'AED')).toBe(3000)
    const bill = r.payables.create({ vendor: 'Sample vendor', description: 'Cloud', bill_date: '2026-12-01', due_date: null,
      amount: 6000, kind: 'business', currency: 'INR' })
    expect(net('payables', 'INR')).toBe(-6000)
    expect(net('business-expense', 'INR')).toBe(6000)
    await r.payables.pay({ bill_id: bill.id, bank_account_id: inr.id, amount: 2500, payment_date: '2026-12-03' })
    expect(r.payables.outstanding(bill.id)).toBe(3500)
    expect(net('payables', 'INR')).toBe(-3500)
    expect(net('business-expense', 'INR')).toBe(6000)
    expect(net('bank:' + inr.id, 'INR')).toBe(47500)
    await expect(r.payables.pay({ bill_id: bill.id, bank_account_id: inr.id, amount: 3501, payment_date: '2026-12-03' })).rejects.toThrow('outstanding')
    await expect(r.payables.pay({ bill_id: bill.id, bank_account_id: aed.id, amount: 500, payment_date: '2026-12-03' })).rejects.toThrow('same currency')
    r.bankTransfers.create({ from_bank_id: aed.id, to_bank_id: inr.id, sent_amount: 1000, exchange_rate: 22.31, rate_source: 'manual', transfer_date: '2026-12-05' })
    const ledger = bankLedger(inr, r.payments.list(), listCashExpenses(db), r.bankTransfers.list())
    expect(ledger.balance).toBe(69810)
    expect(net('bank:' + inr.id, 'INR')).toBe(ledger.balance)
    expect(net('bank:' + aed.id, 'AED')).toBe(2000)
    await r.payments.void(receipt.id, 'Wrong bank receipt')
    expect(net('receivables', 'INR')).toBe(100000)
    expect(net('bank:' + aed.id, 'AED')).toBe(-1000)
    for (const currency of ['INR', 'AED']) {
      const lines = journalBalances(readMoneyJournal(db)).filter(line => line.currency === currency)
      expect(lines.reduce((sum, line) => sum + line.debit - line.credit, 0)).toBe(0)
    }
    const results = await Promise.allSettled([
      r.payables.pay({ bill_id: bill.id, bank_account_id: inr.id, amount: 3500, payment_date: '2026-12-06' }),
      r.payables.pay({ bill_id: bill.id, bank_account_id: inr.id, amount: 3500, payment_date: '2026-12-06' }),
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(r.payables.outstanding(bill.id)).toBe(0)
    expect(net('payables', 'INR')).toBe(0)
  } finally { db.close(); setDbDriver(null) }
})

import { calculateInvoice, calculateProject, calculateProjectCosts } from '../../domain'

test('included project expenses reduce profit; excluded expenses are billed exactly once and never inflate contract receipts', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const bank = r.bankAccounts.create({ holder: 'Alex', bank_name: 'A', currency: 'AED', opening_balance: 0 })
    const customer = r.customers.create({ client_name: 'Client' })
    const project = r.projects.create({ name: 'Website', status: 'In Progress', customer_id: customer.id, agreed_hours: 20, rate_per_hour: 10000, contract_currency: 'AED' })
    const shared = { expense_date: '2026-12-02', bank_account_id: bank.id, kind: 'project' as const,
      project_id: project.id, amount: 10000, project_amount: null }
    const included = r.expenseItems.create({ ...shared, description: 'Domain', cost_treatment: 'included' })
    const extra = r.expenseItems.create({ ...shared, description: 'Hosting', cost_treatment: 'excluded' })
    expect(included.project_amount).toBe(10000)
    expect(calculateProjectCosts(200000, 0, r.expenseItems.list(), [])).toMatchObject({ included: 10000, extra: 10000, unbilled: 10000, totalBillable: 210000, expectedNet: 190000, cashNet: -20000 })
    const invoiceInput = { customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-03',
      currency: 'AED' as const, billed_amount: 210000, pay_to_bank_id: bank.id, invoice_pct: 1 }
    await expect(r.invoices.create({ ...invoiceInput, expense_ids: [included.id] })).rejects.toThrow('Reimbursable')
    const invoice = await r.invoices.create({ ...invoiceInput, expense_ids: [extra.id] })
    expect(invoice.reimbursement_amount).toBe(10000)
    expect(r.expenseItems.getById(extra.id)?.invoice_id).toBe(invoice.id)
    await expect(r.invoices.create({ ...invoiceInput, expense_ids: [extra.id] })).rejects.toThrow('billed elsewhere')
    expect(() => r.expenseItems.softDelete(extra.id)).toThrow('linked to an invoice')
    const payment = await r.payments.create({ invoice_id: invoice.id, date_received: '2026-12-04', bank_account_id: bank.id,
      amount: 210000, status: 'Received' })
    expect(payment.project_credit).toBe(200000)
    const calculation = calculateInvoice(invoice, [payment])
    const totals = calculateProject(project, [{ invoice, calculation }], [payment])
    expect(totals).toMatchObject({ expected: 200000, received: 200000, balance: 0 })
    const costs = calculateProjectCosts(totals.expected, totals.received, r.expenseItems.list(),
      [{ billed: invoice.billed_amount, reimbursement: invoice.reimbursement_amount!, applied: calculation.applied }])
    expect(costs).toMatchObject({ expectedNet: 190000, unbilled: 0, reimbursed: 10000, cashNet: 190000 })
    const ledger = bankLedger(bank, r.payments.list(), listCashExpenses(db), r.bankTransfers.list())
    expect(ledger.balance).toBe(190000)
    const journal = journalBalances(readMoneyJournal(db))
    expect(journal.find(line => line.account === 'project-expense')?.debit).toBe(20000)
    expect(journal.find(line => line.account === 'expense-reimbursement')?.credit).toBe(10000)
    expect(journal.find(line => line.account === 'bank:' + bank.id)?.debit! - journal.find(line => line.account === 'bank:' + bank.id)?.credit!).toBe(190000)
    const disposable = await r.invoices.create({ ...invoiceInput, billed_amount: 2000 })
    await r.invoices.softDelete(disposable.id)
    expect(db.execute('PRAGMA foreign_key_check').rows.length).toBe(0)
  } finally { db.close(); setDbDriver(null) }
})

import { decodeBackup, encodeBackup, makeBackup, restoreBackup } from '../backup'

test('backup roundtrip preserves unicode, bank ledger, received-payment guards and rolls back broken restores', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const bank = r.bankAccounts.create({ holder: 'Mustafā ₹', bank_name: 'Example', currency: 'INR', opening_balance: 5000 })
    const customer = r.customers.create({ client_name: 'Sample – العميل' })
    const project = r.projects.create({ name: 'Sample', status: 'In Progress', customer_id: customer.id, agreed_hours: 1, rate_per_hour: 10000, contract_currency: 'INR' })
    const invoice = await r.invoices.create({ customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-01',
      currency: 'INR', billed_amount: 10000, pay_to_bank_id: bank.id })
    const payment = await r.payments.create({ invoice_id: invoice.id, bank_account_id: bank.id, status: 'Received', amount: 10000,
      date_received: '2026-12-02' })
    const backup = await makeBackup(db)
    const decoded = decodeBackup(encodeBackup(backup))
    expect(decoded).toEqual(backup)
    r.bankAccounts.update(bank.id, { opening_balance: 0 })
    await restoreBackup(db, decoded)
    expect(r.bankAccounts.getById(bank.id)?.opening_balance).toBe(5000)
    expect(() => db.execute('UPDATE payments SET amount=1 WHERE id=?', [payment.id])).toThrow('immutable')
    const broken = await makeBackup(db)
    broken.tables.payments![0]!.bank_account_id = 'missing'
    await expect(restoreBackup(db, broken)).rejects.toThrow()
    expect(r.payments.getById(payment.id)?.bank_account_id).toBe(bank.id)
    expect(() => db.execute('DELETE FROM payments WHERE id=?', [payment.id])).toThrow('immutable')
  } finally { db.close(); setDbDriver(null) }
})

import { invoicePdf } from '../../pdf/invoice'

test('receipt PDF escapes user text and shows actual received bank and zero balance', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const bank = r.bankAccounts.create({ holder: 'Sample', bank_name: 'Example Bank', currency: 'INR' })
    const customer = r.customers.create({ client_name: '<script>unsafe</script>', billing_address: 'Suite <5>\nMain Street' })
    const project = r.projects.create({ name: 'Project A', status: 'Completed', customer_id: customer.id, agreed_hours: 1, rate_per_hour: 10000, contract_currency: 'INR' })
    const invoice = await r.invoices.create({ customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-01',
      currency: 'INR', billed_amount: 10000, pay_to_bank_id: bank.id })
    await r.payments.create({ invoice_id: invoice.id, bank_account_id: bank.id, status: 'Received', amount: 10000, date_received: '2026-12-02' })
    const pdf = invoicePdf({ invoice, customer, accounts: [bank], project, services: [], payments: r.payments.list(), profile: { name: 'Alex & Kim' } })
    expect(pdf.html).toContain('Payment Receipt')
    expect(pdf.html).toContain('Paid To')
    expect(pdf.html).toContain('&lt;script&gt;unsafe&lt;/script&gt;')
    expect(pdf.html).not.toContain('<script>')
    expect(pdf.html).toContain('Alex &amp; Kim')
    expect(pdf.html).toContain('Suite &lt;5&gt;<br>Main Street')
    expect(pdf.fileName.endsWith('.pdf')).toBe(true)
  } finally { db.close(); setDbDriver(null) }
})

test('each bank owns its opening balance and legacy allocations conserve cash and equity', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const first = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Bank A', currency: 'INR', opening_balance: 10000 })
    const second = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Bank B', currency: 'INR', opening_balance: 20000 })
    const gulf = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Bank C', currency: 'AED', opening_balance: 40000 })
    const net = (account: string, currency: string) => {
      const line = journalBalances(readMoneyJournal(db)).find(line => line.account === account && line.currency === currency)
      return (line?.debit ?? 0) - (line?.credit ?? 0)
    }
    expect(net('bank:' + first.id, 'INR')).toBe(10000)
    expect(net('bank:' + second.id, 'INR')).toBe(20000)
    expect(net('bank:' + gulf.id, 'AED')).toBe(40000)
    expect(net('opening-equity', 'INR')).toBe(-30000)
    expect(net('billed-revenue', 'INR')).toBe(0)

    r.settings.set('opening_savings_INR', '50000')
    expect(net('unallocated-cash', 'INR')).toBe(50000)
    await expect(r.bankAccounts.allocateLegacyOpening(gulf.id, 10000)).rejects.toThrow('remaining unallocated')
    await expect(r.bankAccounts.allocateLegacyOpening(first.id, 50001)).rejects.toThrow('remaining unallocated')
    await expect(r.bankAccounts.allocateLegacyOpening(first.id, 0)).rejects.toThrow('remaining unallocated')
    expect(r.bankAccounts.getById(first.id)?.opening_balance).toBe(10000)
    expect(r.settings.get('opening_savings_INR')).toBe('50000')

    const updated = await r.bankAccounts.allocateLegacyOpening(first.id, 20000)
    expect(updated.opening_balance).toBe(30000)
    expect(bankLedger(updated, [], [], []).balance).toBe(30000)
    expect(net('unallocated-cash', 'INR')).toBe(30000)
    expect(net('opening-equity', 'INR')).toBe(-80000)

    const results = await Promise.allSettled([
      r.bankAccounts.allocateLegacyOpening(second.id, 30000),
      r.bankAccounts.allocateLegacyOpening(second.id, 30000),
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(r.settings.get('opening_savings_INR')).toBe('0')
    expect(net('bank:' + first.id, 'INR')).toBe(30000)
    expect(net('bank:' + second.id, 'INR')).toBe(50000)
    expect(net('unallocated-cash', 'INR')).toBe(0)
    expect(net('opening-equity', 'INR')).toBe(-80000)
    expect(net('billed-revenue', 'INR')).toBe(0)
    expect(net('bank:' + gulf.id, 'AED')).toBe(40000)

    r.settings.set('opening_savings_AED', '-5000')
    expect((await r.bankAccounts.allocateLegacyOpening(gulf.id, 5000)).opening_balance).toBe(35000)
    expect(net('bank:' + gulf.id, 'AED')).toBe(35000)
    expect(net('opening-equity', 'AED')).toBe(-35000)
    expect(net('unallocated-cash', 'AED')).toBe(0)
  } finally { db.close(); setDbDriver(null) }
})

import { financialOverview } from '../../domain'
import { readBankActivity } from '../repositories/bankActivity'

test('fixed quotes, service snapshots, one pending receipt, hidden banks and transfers reconcile end to end', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const aed = r.bankAccounts.create({ holder: 'Alex', bank_name: 'UAE', currency: 'AED', opening_balance: 30_000 })
    const inr = r.bankAccounts.create({ holder: 'Alex', bank_name: 'India', currency: 'INR', opening_balance: 50_000, show_on_dashboard: 0 })
    const customer = r.customers.create({ client_name: 'Client' })
    const project = r.projects.create({ name: 'Website', status: 'In Progress', customer_id: customer.id, fixed_fee: 200_000, contract_currency: 'AED' })
    expect(calculateProject(project, [], []).expected).toBe(200_000)
    expect(() => r.projects.update(project.id, { fixed_fee: 2.5 })).toThrow('fixed project fee')
    const service = r.services.create({ customer_id: customer.id, description: 'Support', currency: 'AED', service_month: '2026-12',
      billing_period: 'Monthly', hours_reserved: 2, hourly_rate: 10_000, excess_hourly_rate: 15_000 })
    const shared = { expense_date: '2026-12-02', bank_account_id: aed.id, kind: 'project' as const, project_id: project.id, amount: 10_000, project_amount: null }
    r.expenseItems.create({ ...shared, description: 'Domain', cost_treatment: 'included' })
    const extra = r.expenseItems.create({ ...shared, description: 'Hosting', cost_treatment: 'excluded' })
    const invoice = await r.invoices.create({ customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-03', currency: 'AED',
      billed_amount: 230_000, pay_to_bank_id: aed.id, service_ids: [service.id], expense_ids: [extra.id], invoice_pct: 1 })
    expect(invoice.billed_service_amount).toBe(20_000)
    r.serviceTimeLogs.create({ service_id: service.id, work_date: '2026-12-04', hours: 3 })
    expect(r.services.calculate(service.id).amount).toBe(35_000)
    expect(() => r.services.update(service.id, { currency: 'INR' })).toThrow('invoiced service')
    expect(() => r.services.softDelete(service.id)).toThrow('invoice or time logs')
    const pending = await r.payments.create({ invoice_id: invoice.id, bank_account_id: aed.id, amount: 230_000, status: 'Pending', date_received: null })
    expect(pending.date_received).toBeNull()
    expect(readBankActivity(db, aed.id)).toHaveLength(2)
    expect(financialOverview(readMoneyJournal(db))).toContainEqual({ currency: 'AED', cash: 10_000, receivable: 230_000, payable: 0, customerCredit: 0 })
    await expect(r.payments.create({ invoice_id: invoice.id, bank_account_id: aed.id, amount: 0, status: 'Received', date_received: '2026-12-05' })).rejects.toThrow('positive receipt amount')
    await expect(r.payments.update(pending.id, { status: 'Received', date_received: '2026-02-30' })).rejects.toThrow('valid receipt date')
    const received = await r.payments.update(pending.id, { status: 'Received', date_received: '2026-12-05' })
    expect(received.project_credit).toBe(200_000)
    const calculation = calculateInvoice(r.invoices.getById(invoice.id)!, r.payments.list())
    expect(calculation.service_subtotal).toBe(20_000)
    expect(calculateProject(project, [{ invoice, calculation }], r.payments.list()).balance).toBe(0)
    const bill = r.payables.create({ vendor: 'Vendor', description: 'Internet', amount: 5_000, currency: 'INR', kind: 'business', bill_date: '2026-12-05', due_date: '2026-12-06' })
    await r.payables.pay({ bill_id: bill.id, bank_account_id: inr.id, amount: 2_000, payment_date: '2026-12-06' })
    r.bankTransfers.create({ from_bank_id: aed.id, to_bank_id: inr.id, sent_amount: 10_000, exchange_rate: 23.25, rate_source: 'manual', transfer_date: '2026-12-07' })
    const overview = financialOverview(readMoneyJournal(db))
    expect(overview).toEqual([
      { currency: 'AED', cash: 230_000, receivable: 0, payable: 0, customerCredit: 0 },
      { currency: 'INR', cash: 280_500, receivable: 0, payable: 3_000, customerCredit: 0 },
    ])
    for (const bank of [aed, inr]) {
      expect(bankLedger(bank, r.payments.list(), listCashExpenses(db), r.bankTransfers.list()).balance)
        .toBe(bank.opening_balance + readBankActivity(db, bank.id).reduce((sum, row) => sum + row.change, 0))
    }
    const backup = await makeBackup(db)
    await restoreBackup(db, backup)
    expect(r.projects.getById(project.id)?.fixed_fee).toBe(200_000)
    expect(r.invoices.getById(invoice.id)?.billed_service_amount).toBe(20_000)
    expect(financialOverview(readMoneyJournal(db))).toEqual(overview)
    // A v7 archive has neither new column. Legacy data keeps the old hourly pricing
    // and derives its historical service subtotal when sufficient data exists.
    const v7 = await makeBackup(db)
    v7.version = 7
    for (const row of v7.tables.customers!) delete row.logo_uri
    for (const row of v7.tables.invoices!) delete row.quote_stages
    for (const row of v7.tables.invoices!) { delete row.line_items; delete row.sales_order_id }
    for (const row of v7.tables.vendor_bills!) delete row.purchase_order_id
    withoutTaxColumns(v7.tables)
    for (const row of v7.tables.payments!) { delete row.bonus_amount; delete row.extra_payment_note }
    delete v7.tables.expense_categories
    for (const table of ['people', 'money_in', 'account_checks']) delete v7.tables[table]
    for (const row of v7.tables.expense_items!) for (const key of ['category_id', 'for_person_id', 'paid_by_person_id', 'billed_amount']) delete row[key]
    for (const row of v7.tables.projects!) { delete row.fixed_fee; row.agreed_hours = 20; row.rate_per_hour = 10_000 }
    for (const row of v7.tables.invoices!) delete row.billed_service_amount
    for (const row of v7.tables.bank_accounts!) for (const key of ['kind', 'use_for_expenses', 'receive_payments']) delete row[key]
    await restoreBackup(db, v7)
    expect(calculateProject(r.projects.getById(project.id)!, [], []).expected).toBe(200_000)
    expect(r.payments.getById(received.id)?.project_credit).toBe(200_000)
    expect(financialOverview(readMoneyJournal(db))).toEqual(overview)
  } finally { db.close(); setDbDriver(null) }
})

test('another account can cover what a transfer, expense or bill is short of, saved together or not at all', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const account = (bank_name: string, currency: 'AED' | 'INR', opening_balance: number) => r.bankAccounts.create({ holder: 'Alex', bank_name, currency, opening_balance })
    const dad = account('Dad', 'AED', 200_000), mom = account('Mom', 'AED', 50_000), india = account('India', 'INR', 0), savings = account('Savings', 'INR', 1_000_000)
    const left = () => [dad, mom, india, savings].map(bank => accountBalances(db, r).get(bank.id)!)
    const send = { from_bank_id: dad.id, to_bank_id: india.id, sent_amount: 210_000, exchange_rate: 25, rate_source: 'manual' as const, transfer_date: '2026-12-24' }
    expect(() => r.bankTransfers.create(send)).toThrow('has only')
    const cover = (from_bank_id: string, sent_amount: number, missing: number) => ({ from_bank_id, to_bank_id: dad.id, date: '2026-12-24', missing, sent_amount, notes: 'Covers it' })

    // Mom can't cover this much, and a failure in the second transfer takes the first one back.
    await expect(saveCovered(db, cover(mom.id, 60_000, 60_000), inside => inside.bankTransfers.create({ ...send, sent_amount: 260_000 }))).rejects.toThrow('has only')
    await expect(saveCovered(db, cover(mom.id, 10_000, 10_000), inside => inside.bankTransfers.create({ ...send, exchange_rate: 0 }))).rejects.toThrow()
    expect(left()).toEqual([200_000, 50_000, 0, 1_000_000])

    await saveCovered(db, cover(mom.id, 10_000, 10_000), inside => inside.bankTransfers.create(send))
    expect(left()).toEqual([0, 40_000, 5_250_000, 1_000_000])
    for (const transfer of r.bankTransfers.list()) r.bankTransfers.softDelete(transfer.id)

    // In another currency, the person says what left that account.
    await saveCovered(db, cover(savings.id, 257_333, 10_000), inside => inside.bankTransfers.create(send))
    expect(r.bankTransfers.list().find(row => row.from_bank_id === savings.id)).toMatchObject({ received_amount: 10_000, from_currency: 'INR', to_currency: 'AED' })
    expect(left()).toEqual([0, 50_000, 5_250_000, 742_667])
    for (const transfer of r.bankTransfers.list()) r.bankTransfers.softDelete(transfer.id)

    // An expense moved from one account to another that holds less.
    const phone = { expense_date: '2026-12-24', description: 'Phone', amount: 210_000, kind: 'personal' as const, project_id: null, cost_treatment: null, project_amount: null }
    const expense = r.expenseItems.create({ ...phone, bank_account_id: savings.id })
    await expect(saveCovered(db, cover(mom.id, 10_000, 10_000), inside => inside.expenseItems.update(expense.id, { ...phone, description: ' ', bank_account_id: dad.id }))).rejects.toThrow('what you purchased')
    expect(left()).toEqual([200_000, 50_000, 0, 790_000])
    await saveCovered(db, cover(mom.id, 10_000, 10_000), inside => inside.expenseItems.update(expense.id, { ...phone, bank_account_id: dad.id }))
    expect(left()).toEqual([0, 40_000, 0, 1_000_000])

    // Paying a bill opens its own transaction, which joins this one.
    const bill = r.payables.create({ vendor: 'Host', description: 'Server', bill_date: '2026-12-01', due_date: null, currency: 'AED', amount: 5_000, kind: 'business' })
    const pay = (amount: number) => saveCovered(db, cover(mom.id, 5_000, 5_000), inside => inside.payables.pay({ bill_id: bill.id, bank_account_id: dad.id, payment_date: '2026-12-01', amount }))
    await expect(pay(6_000)).rejects.toThrow('outstanding')
    expect(left()).toEqual([0, 40_000, 0, 1_000_000])
    await pay(5_000)
    expect(left()).toEqual([0, 35_000, 0, 1_000_000])
  } finally { db.close(); setDbDriver(null) }
})

test('an account is short only of what a change newly takes out', () => {
  expect(shortOf(200_000, 210_000)).toBe(10_000)
  expect(shortOf(200_000, 200_000)).toBe(0)
  expect(shortOf(0, 5_000)).toBe(5_000)
  // Already below zero: spending more also makes up the old gap, while an edit that takes nothing more is left alone.
  expect(shortOf(-10_000, 5_000)).toBe(15_000)
  expect(shortOf(-10_000, 0)).toBe(0)
  expect(shortOf(-10_000, -4_000)).toBe(0)
})
