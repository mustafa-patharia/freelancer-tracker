import type { DbClient } from '../db'
import { createRepositories } from './index'

export type BankActivity = {
  key: string
  date: string
  title: string
  description: string
  change: number
  source: 'invoice' | 'expense' | 'legacy-expense' | 'bill' | 'transfer' | 'money-in'
  sourceId: string
}

/** Actual cash movements only. Pending receipts and unpaid bills never appear.
 * Original and reversing receipts are both retained, including voided invoices. */
export function readBankActivity(db: DbClient, bankId: string): BankActivity[] {
  const r = createRepositories(db)
  const banks = new Map(r.bankAccounts.list().map(bank => [bank.id, bank.nickname || bank.bank_name]))
  const invoices = new Map(r.invoices.list().map(invoice => [invoice.id, invoice.code]))
  const bills = new Map(r.payables.list().map(bill => [bill.id, bill]))
  const people = new Map(r.people.list().map(person => [person.id, person.name]))
  const rows: BankActivity[] = []
  for (const p of r.payments.list()) {
    if (p.bank_account_id !== bankId || p.status !== 'Received' || !p.date_received) continue
    rows.push({ key: 'receipt:' + p.id, date: p.date_received,
      title: p.reverses_payment_id ? 'Receipt reversal' : 'Client receipt',
      description: invoices.get(p.invoice_id) ?? p.code, change: p.amount, source: 'invoice', sourceId: p.invoice_id })
  }
  for (const e of r.expenseItems.list()) {
    if (e.bank_account_id !== bankId) continue
    rows.push({ key: 'expense:' + e.id, date: e.expense_date, title: e.description, description: e.for_person_id ? 'Recoverable, ' + (people.get(e.for_person_id) ?? 'person') : e.kind + ' expense',
      change: -e.amount, source: 'expense', sourceId: e.id })
  }
  for (const e of r.expenses.list()) {
    if (e.bank_account_id !== bankId || !e.personal && !e.business) continue
    rows.push({ key: 'legacy:' + e.id, date: e.month, title: e.notes || 'Historical expense',
      description: 'Monthly entry', change: -e.personal - e.business, source: 'legacy-expense', sourceId: e.id })
  }
  const kinds = { refund: 'Refund', repayment: 'Repayment', held: 'Advance', interest: 'Interest or cashback', other: 'Other income' }
  for (const m of r.moneyIn.list()) {
    if (m.bank_account_id !== bankId) continue
    rows.push({ key: 'money-in:' + m.id, date: m.received_date, title: m.description,
      description: [kinds[m.kind], m.person_id && 'from ' + (people.get(m.person_id) ?? 'person')].filter(Boolean).join(', '), change: m.amount, source: 'money-in', sourceId: m.id })
  }
  for (const p of r.payables.listPayments()) {
    if (p.bank_account_id !== bankId) continue
    rows.push({ key: 'bill:' + p.id, date: p.payment_date, title: bills.get(p.bill_id)?.vendor ?? 'Vendor payment',
      description: bills.get(p.bill_id)?.description ?? 'Bill payment', change: -p.amount, source: 'bill', sourceId: p.bill_id })
  }
  for (const t of r.bankTransfers.list()) {
    if (t.from_bank_id !== bankId && t.to_bank_id !== bankId) continue
    const incoming = t.to_bank_id === bankId
    rows.push({ key: 'transfer:' + t.id, date: t.transfer_date, title: incoming ? 'Transfer in' : 'Transfer out',
      description: (incoming ? 'From ' : 'To ') + (banks.get(incoming ? t.from_bank_id : t.to_bank_id) ?? 'account'),
      change: incoming ? t.received_amount : -t.sent_amount, source: 'transfer', sourceId: t.id })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key))
}
