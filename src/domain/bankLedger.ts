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

/** Received payments include reversal rows, not Pending; transfers are never income or expenses. */
export function bankLedger(bank: LedgerBank, payments: readonly CalculatedPayment[],
  expenses: readonly LedgerExpense[], transfers: readonly LedgerTransfer[]) {
  const received = payments.filter(p => p.bank_account_id === bank.id && p.status === 'Received')
    .reduce((sum, p) => sum + p.amount, 0)
  const spent = expenses.filter(e => e.bank_account_id === bank.id)
    .reduce((sum, e) => sum + e.personal + e.business, 0)
  const incoming = transfers.filter(t => t.to_bank_id === bank.id).reduce((sum, t) => sum + t.received_amount, 0)
  const outgoing = transfers.filter(t => t.from_bank_id === bank.id).reduce((sum, t) => sum + t.sent_amount, 0)
  return { received, spent, incoming, outgoing, balance: bank.opening_balance + received - spent + incoming - outgoing }
}
