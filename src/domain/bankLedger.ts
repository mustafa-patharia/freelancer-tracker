import { roundDecimal } from './money'
import type { CalculatedPayment, Currency, Expense, MinorUnits } from './types'

export interface LedgerBank {
  id: string
  currency: Currency
  opening_balance: MinorUnits
}

export interface LedgerExpense extends Expense {
  bank_account_id: string | null
}

export interface LedgerTransfer {
  from_bank_id: string
  to_bank_id: string
  sent_amount: MinorUnits
  received_amount: MinorUnits
  transfer_date: string
}

/** Real bank transfers retain both sides to the nearest minor unit, including INR paise. */
export function transferReceipt(sent: MinorUnits, rate: number): MinorUnits {
  if (!Number.isSafeInteger(sent) || sent <= 0 || !Number.isFinite(rate) || rate <= 0) {
    throw new Error('Enter a positive amount and exchange rate.')
  }
  const amount = roundDecimal(sent * rate)
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('The receiving amount is invalid or rounds to zero.')
  return amount
}

/** Received payments include reversal rows, not Pending; transfers, and money between you and someone else, are never income or expenses. */
export function bankLedger(bank: LedgerBank, payments: readonly CalculatedPayment[],
  expenses: readonly LedgerExpense[], transfers: readonly LedgerTransfer[]) {
  const received = payments.filter(p => p.bank_account_id === bank.id && p.status === 'Received')
    .reduce((sum, p) => sum + p.amount, 0)
  const own = expenses.filter(e => e.bank_account_id === bank.id)
  const spent = own.reduce((sum, e) => sum + e.personal + e.business, 0)
  const income = own.reduce((sum, e) => sum + (e.income ?? 0), 0)
  const for_others = own.reduce((sum, e) => sum + (e.for_others ?? 0), 0)
  const from_others = own.reduce((sum, e) => sum + (e.from_others ?? 0), 0)
  const incoming = transfers.filter(t => t.to_bank_id === bank.id).reduce((sum, t) => sum + t.received_amount, 0)
  const outgoing = transfers.filter(t => t.from_bank_id === bank.id).reduce((sum, t) => sum + t.sent_amount, 0)
  return { received, income, spent, for_others, from_others, incoming, outgoing,
    balance: bank.opening_balance + received + income - spent + from_others - for_others + incoming - outgoing }
}

/** What an account would be short of after `out` more leaves it. A change that takes nothing more out is never short, even in an account already below zero. */
export const shortOf = (balance: MinorUnits, out: MinorUnits) => out > 0 ? Math.max(0, out - balance) : 0

/**
 * Money in one account, or in several of the same currency together, from the opening balance to now, in total and by month.
 * Each month closes where the next one starts, so the last closing balance is always the current balance.
 * Together, a transfer between two of the accounts is left out: no money came in or went out.
 * Months without any movement are left out.
 */
export function accountReport(banks: readonly LedgerBank[], payments: readonly CalculatedPayment[],
  expenses: readonly LedgerExpense[], transfers: readonly LedgerTransfer[]) {
  const ids = new Set(banks.map(bank => bank.id)), opening = banks.reduce((sum, bank) => sum + bank.opening_balance, 0)
  if (new Set(banks.map(bank => bank.currency)).size > 1) throw new Error('Accounts in different currencies cannot be added together.')
  const empty = () => ({ received: 0, income: 0, business: 0, personal: 0, from_others: 0, for_others: 0, incoming: 0, outgoing: 0 })
  type Movement = ReturnType<typeof empty>
  const byMonth = new Map<string, Movement>(), total = empty()
  // An old record may lack its date. The money is in the balance, but in no month.
  let undated = 0
  const add = (month: string, part: Partial<Movement>) => {
    const row = byMonth.get(month) ?? empty()
    for (const [key, amount] of Object.entries(part) as [keyof Movement, MinorUnits][]) { row[key] += amount; total[key] += amount }
    byMonth.set(month, row)
  }
  for (const row of payments) {
    if (!ids.has(row.bank_account_id) || row.status !== 'Received') continue
    if (row.date_received) add(row.date_received.slice(0, 7), { received: row.amount })
    else undated += row.amount
  }
  for (const row of expenses) if (row.bank_account_id && ids.has(row.bank_account_id)) add(row.month, { business: row.business, personal: row.personal,
    income: row.income ?? 0, from_others: row.from_others ?? 0, for_others: row.for_others ?? 0 })
  for (const row of transfers) {
    const month = row.transfer_date.slice(0, 7), into = ids.has(row.to_bank_id), from = ids.has(row.from_bank_id)
    if (into && !from) add(month, { incoming: row.received_amount })
    if (from && !into) add(month, { outgoing: row.sent_amount })
  }
  const change = (row: Movement) => row.received + row.income - row.business - row.personal + row.from_others - row.for_others + row.incoming - row.outgoing
  total.received += undated
  let closing = opening + undated
  const months = [...byMonth].sort(([a], [b]) => a.localeCompare(b)).map(([month, row]) => {
    closing += change(row)
    return { month, ...row, change: change(row), closing }
  }).filter(row => Object.keys(empty()).some(key => row[key as keyof Movement]))
  return { opening, ...total, balance: closing, months }
}
