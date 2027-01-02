// @ts-ignore Bun provides bun:test for repository tests.
import { expect, test } from 'bun:test'
import { bankLedger, calculateInvoice, financialOverview, journalBalances } from '../../domain'
import { invoiceDocument, invoicePdf } from '../../pdf/invoice'
import { createRepositories, openDatabase, runMigrations, setDbDriver } from '..'
import { listCashExpenses } from '../repositories/cashExpenses'
import { readMoneyJournal } from '../repositories/moneyJournal'
import { createBunSqliteDriver } from './bunSqliteDriver'

test('one invoice paid by bank and cash, then moved, spent and reversed, reconciles everywhere', async () => {
  setDbDriver(createBunSqliteDriver())
  const db = openDatabase(':memory:')
  try {
    await runMigrations(db)
    const r = createRepositories(db)
    const bank = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Example Bank', currency: 'INR', account_number: '000111' })
    const cash = r.bankAccounts.create({ kind: 'cash', bank_name: 'Wallet', currency: 'INR', opening_balance: 5_000, account_number: 'ignored', use_for_expenses: 0 })
    expect(bank).toMatchObject({ kind: 'bank', use_for_expenses: 1, receive_payments: 1 })
    expect(cash).toMatchObject({ kind: 'cash', code: 'CSH-1', holder: 'Wallet', account_number: null, use_for_expenses: 0, receive_payments: 1 })
    expect(() => r.bankAccounts.create({ kind: 'cash', bank_name: ' ', currency: 'INR' })).toThrow('Enter a name')
    expect(() => r.bankAccounts.create({ bank_name: 'No Holder', currency: 'INR' })).toThrow('Account holder')
    expect(r.bankAccounts.update(cash.id, { bank_name: 'Cash Box', use_for_expenses: 1 })).toMatchObject({ kind: 'cash', holder: 'Cash Box', use_for_expenses: 1 })

    const customer = r.customers.create({ client_name: 'Sample Customer' })
    const project = r.projects.create({ name: 'Site', status: 'In Progress', customer_id: customer.id, fixed_fee: 100_000, contract_currency: 'INR' })
    const invoice = await r.invoices.create({ customer_id: customer.id, project_id: project.id, invoice_date: '2026-12-01', currency: 'INR', billed_amount: 100_000, pay_to_bank_id: bank.id })
    const pay = (account: string, amount: number, date: string) =>
      r.payments.create({ invoice_id: invoice.id, bank_account_id: account, amount, date_received: date, status: 'Received' })
    const status = () => calculateInvoice(r.invoices.getById(invoice.id)!, r.payments.listByInvoice(invoice.id))
    const balance = (id: string) => bankLedger(r.bankAccounts.getById(id)!, r.payments.list(), listCashExpenses(db), r.bankTransfers.list()).balance
    const owed = () => journalBalances(readMoneyJournal(db)).filter(line => line.account === 'receivables').reduce((sum, line) => sum + line.debit - line.credit, 0)

    const first = await pay(bank.id, 60_000, '2026-12-02')
    expect(status()).toMatchObject({ status: 'PARTIALLY PAID', receivable: 40_000 })
    expect(owed()).toBe(40_000)
    const content = () => ({ invoice: r.invoices.getById(invoice.id)!, customer, accounts: r.bankAccounts.list(), project, services: [], payments: r.payments.listByInvoice(invoice.id), profile: { name: 'Alex' } })
    expect(invoiceDocument(content())).toMatchObject({ title: 'Invoice', payments: [{ method: 'Example Bank' }], payTo: { title: 'Pay To' } })

    await pay(cash.id, 40_000, '2026-12-03')
    expect(status()).toMatchObject({ status: 'PAID', receivable: 0 })
    expect(owed()).toBe(0)
    expect(invoiceDocument(content())).toMatchObject({ title: 'Payment Receipt', payments: [{ method: 'Example Bank' }, { method: 'Cash' }], payTo: null })
    expect(invoicePdf(content()).html).toContain('Payments Received')
    await expect(r.payments.create({ invoice_id: invoice.id, bank_account_id: cash.id, amount: 1, status: 'Pending' })).rejects.toThrow('already paid in full')

    r.bankTransfers.create({ from_bank_id: bank.id, to_bank_id: cash.id, sent_amount: 10_000, exchange_rate: 1, rate_source: 'manual', transfer_date: '2026-12-04' })
    r.expenseItems.create({ expense_date: '2026-12-05', description: 'Taxi', bank_account_id: cash.id, amount: 2_500, kind: 'freelance', project_id: null, cost_treatment: null, project_amount: null })
    expect([balance(bank.id), balance(cash.id)]).toEqual([50_000, 52_500])
    expect(financialOverview(readMoneyJournal(db))[0]).toMatchObject({ cash: 102_500, receivable: 0 })

    // Reversing one of the payments opens only that part of the invoice again.
    await r.payments.void(first.id, 'Bounced')
    expect(status()).toMatchObject({ status: 'PARTIALLY PAID', receivable: 60_000 })
    expect(owed()).toBe(60_000)
    await pay(cash.id, 60_000, '2026-12-06')
    expect(status().status).toBe('PAID')
    expect(owed()).toBe(0)
    expect(r.payments.list().reduce((sum, payment) => sum + (payment.project_credit ?? 0), 0)).toBe(100_000)
  } finally { db.close(); setDbDriver(null) }
})
