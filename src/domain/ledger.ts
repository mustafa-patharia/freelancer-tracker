import { calculateInvoice, calculatePaidBonus, paymentCredit, settleIn } from './invoice'
import type { CalculatedPayment, Currency, CurrencyTotals, Invoice, MinorUnits } from './types'
import type { LedgerBank, LedgerExpense, LedgerTransfer } from './bankLedger'

export type JournalLine = { account: string; currency: Currency; debit: MinorUnits; credit: MinorUnits }
export type JournalEntry = { source: string; date: string; lines: JournalLine[] }
type Bill = { id: string; currency: Currency; amount: MinorUnits; kind: 'business' | 'personal'; bill_date: string }
type MoneyIn = { id: string; received_date: string; bank_account_id: string; currency: Currency; amount: MinorUnits; kind: string; refund_of: string | null; person_id: string | null }
type BillPayment = { id: string; bill_id: string; currency: Currency; amount: MinorUnits; bank_account_id: string; payment_date: string }

/**
 * An operational money-flow journal, not a statutory functional-currency general ledger.
 * Every source posts a balanced entry in EACH native currency. FX clearing explicitly bridges
 * currencies, without treating a conversion as earned revenue or inventing a home-currency rate.
 * Source IDs are stable so a report rebuild never posts the same transaction twice.
 */
export function buildMoneyJournal(input: {
  banks: readonly LedgerBank[]
  invoices: readonly Invoice[]
  payments: readonly CalculatedPayment[]
  expenses: readonly (LedgerExpense & { id: string; expense_date?: string; kind?: string; for_person_id?: string | null; paid_by_person_id?: string | null })[]
  moneyIn?: readonly MoneyIn[]
  transfers: readonly (LedgerTransfer & { id: string; from_currency: Currency; to_currency: Currency })[]
  bills: readonly Bill[]
  billPayments: readonly BillPayment[]
  unallocatedOpening?: CurrencyTotals
  openingDate: string
}): JournalEntry[] {
  const journal: JournalEntry[] = []
  const bankAccount = (id: string | null) => id ? 'bank:' + id : 'unallocated-cash'
  function post(source: string, date: string, lines: JournalLine[]) {
    const nonzero = lines.filter(line => line.debit || line.credit)
    if (!nonzero.length) return
    const net: CurrencyTotals = {}
    for (const line of nonzero) {
      if (!Number.isSafeInteger(line.debit) || !Number.isSafeInteger(line.credit) || line.debit < 0 || line.credit < 0 ||
          (line.debit && line.credit)) throw new Error('Invalid journal amount.')
      net[line.currency] = (net[line.currency] ?? 0) + line.debit - line.credit
    }
    if (Object.values(net).some(value => value !== 0)) throw new Error('Unbalanced journal entry: ' + source)
    journal.push({ source, date, lines: nonzero })
  }
  const debit = (account: string, currency: Currency, amount: number): JournalLine =>
    amount >= 0 ? { account, currency, debit: amount, credit: 0 } : { account, currency, debit: 0, credit: -amount }
  const credit = (account: string, currency: Currency, amount: number) => debit(account, currency, -amount)
  for (const bank of input.banks) {
    post('opening:' + bank.id, input.openingDate, [debit(bankAccount(bank.id), bank.currency, bank.opening_balance), credit('opening-equity', bank.currency, bank.opening_balance)])
  }
  for (const [currency, amount] of Object.entries(input.unallocatedOpening ?? {}) as [Currency, number][]) {
    post('unallocated-opening:' + currency, input.openingDate, [debit(bankAccount(null), currency, amount), credit('opening-equity', currency, amount)])
  }
  for (const invoice of input.invoices) {
    const c = invoice.currency
    post('invoice:' + invoice.id, invoice.invoice_date, [debit('receivables', c, invoice.billed_amount), credit('billed-revenue', c, invoice.billed_amount - (invoice.reimbursement_amount ?? 0)), credit('expense-reimbursement', c, invoice.reimbursement_amount ?? 0)])
    const receipts = input.payments.filter(p => p.invoice_id === invoice.id && p.status === 'Received' && p.reverses_payment_id == null)
      .sort((a, b) => (a.date_received ?? '').localeCompare(b.date_received ?? '') || a.code.localeCompare(b.code))
    // Payments fill the invoice in turn: each one posts only what the ones before it left open.
    let earlier = 0
    for (const payment of receipts) {
      const settled = payment.settled_invoice_ccy ?? 0
      const upTo = (total: number) => Math.min(invoice.billed_amount, Math.max(0, total))
      const applied = upTo(earlier + settled) - upTo(earlier)
      const explicitBonus = settleIn(invoice, payment.currency, payment.bonus_amount ?? 0) ?? 0
      const plannedBonus = (calculatePaidBonus(invoice, earlier + settled) ?? 0) - (calculatePaidBonus(invoice, earlier) ?? 0)
      const bonus = explicitBonus + plannedBonus
      // A voided receipt is undone by its reversal, so it leaves the invoice as open as it was.
      if (payment.voided_at == null) earlier += settled
      const excess = Math.max(0, settled - applied - plannedBonus)
      const lines: JournalLine[] = [debit('tds-receivable', payment.currency, payment.tds_amount ?? 0)]
      if (payment.currency === c) {
        lines.push(debit(bankAccount(payment.bank_account_id), c, payment.amount))
        // A same-currency receipt is exact; excess not explicitly earned stays customer credit.
        lines.push(credit('receivables', c, applied), credit('bonus-revenue', c, bonus),
          credit('customer-credit', c, paymentCredit(payment) - applied - bonus))
      } else {
        lines.push(debit(bankAccount(payment.bank_account_id), payment.currency, payment.amount),
          credit('fx-clearing', payment.currency, paymentCredit(payment)))
        lines.push(debit('fx-clearing', c, settled + explicitBonus), credit('receivables', c, applied),
          credit('bonus-revenue', c, bonus), credit('customer-credit', c, excess))
      }
      post('receipt:' + payment.id, payment.date_received ?? invoice.invoice_date, lines)
      for (const reversal of input.payments.filter(p => p.reverses_payment_id === payment.id && p.status === 'Received')) {
        post('receipt-reversal:' + reversal.id, reversal.date_received ?? payment.date_received ?? invoice.invoice_date,
          lines.map(line => ({ ...line, debit: line.credit, credit: line.debit })))
      }
    }
    const calc = calculateInvoice(invoice, input.payments)
    if (calc.approved_shortfall > 0) {
      const writeoff = Math.max(0, invoice.billed_amount - calc.applied)
      post('short-pay:' + invoice.id, invoice.short_pay_approved_at!.slice(0, 10),
        [debit('short-pay-adjustment', c, writeoff), credit('receivables', c, writeoff)])
    }
  }
  for (const expense of input.expenses) {
    const paid = expense.paid_by_person_id ? 'person:' + expense.paid_by_person_id : bankAccount(expense.bank_account_id), lent = expense.for_others ?? 0
    post('expense:' + expense.id, expense.expense_date ?? expense.month + '-01', [debit('person:' + expense.for_person_id, expense.currency, lent), debit(expense.kind === 'project' ? 'project-expense' : 'business-expense', expense.currency, expense.business),
      debit('personal-drawings', expense.currency, expense.personal), credit(paid, expense.currency, expense.business + expense.personal + lent)])
  }
  for (const row of input.moneyIn ?? []) {
    const from = row.person_id ? 'person:' + row.person_id : row.kind !== 'refund' ? 'other-income' : row.refund_of === 'business' ? 'business-expense' : 'personal-drawings'
    post('money-in:' + row.id, row.received_date, [debit(bankAccount(row.bank_account_id), row.currency, row.amount), credit(from, row.currency, row.amount)])
  }
  for (const bill of input.bills) {
    post('bill:' + bill.id, bill.bill_date, [debit(bill.kind === 'business' ? 'business-expense' : 'personal-drawings', bill.currency, bill.amount),
      credit('payables', bill.currency, bill.amount)])
  }
  for (const payment of input.billPayments) {
    post('bill-payment:' + payment.id, payment.payment_date, [debit('payables', payment.currency, payment.amount),
      credit(bankAccount(payment.bank_account_id), payment.currency, payment.amount)])
  }
  for (const transfer of input.transfers) {
    const from = transfer.from_currency, to = transfer.to_currency
    post('transfer:' + transfer.id, transfer.transfer_date, from === to ? [
      debit(bankAccount(transfer.to_bank_id), to, transfer.received_amount),
      credit(bankAccount(transfer.from_bank_id), from, transfer.sent_amount),
    ] : [
      debit('fx-clearing', from, transfer.sent_amount), credit(bankAccount(transfer.from_bank_id), from, transfer.sent_amount),
      debit(bankAccount(transfer.to_bank_id), to, transfer.received_amount), credit('fx-clearing', to, transfer.received_amount),
    ])
  }
  return journal
}

export function journalBalances(journal: readonly JournalEntry[]) {
  const balances = new Map<string, JournalLine>()
  for (const entry of journal) for (const line of entry.lines) {
    const key = line.currency + ':' + line.account
    const total = balances.get(key) ?? { account: line.account, currency: line.currency, debit: 0, credit: 0 }
    total.debit += line.debit
    total.credit += line.credit
    balances.set(key, total)
  }
  return [...balances.values()]
}

/** Overview reconciles directly to the operational ledger, including hidden dashboard banks.
 * Unallocated opening balances stay separate; currencies are never combined. */
export function financialOverview(journal: readonly JournalEntry[]) {
  const totals = new Map<Currency, { currency: Currency; cash: number; receivable: number; payable: number; customerCredit: number }>()
  for (const line of journalBalances(journal)) {
    const account = line.account
    if (!account.startsWith('bank:') && !['receivables', 'payables', 'customer-credit'].includes(account)) continue
    const row = totals.get(line.currency) ?? { currency: line.currency, cash: 0, receivable: 0, payable: 0, customerCredit: 0 }
    const net = line.debit - line.credit
    if (account.startsWith('bank:')) row.cash += net
    if (account === 'receivables') row.receivable += net
    if (account === 'payables') row.payable -= net
    if (account === 'customer-credit') row.customerCredit -= net
    totals.set(line.currency, row)
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency))
}
