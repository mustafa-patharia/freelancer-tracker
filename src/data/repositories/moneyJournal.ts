import { buildMoneyJournal, type CurrencyTotals } from '../../domain'
import type { DbClient } from '../db'
import { createRepositories, listLegacyOpeningBalances } from './index'

export function readMoneyJournal(db: DbClient) {
  const r = createRepositories(db)
  const settings = r.settings.getAll()
  const opening: CurrencyTotals = {}
  for (const { currency, amount } of listLegacyOpeningBalances(db)) opening[currency] = amount
  return buildMoneyJournal({
    banks: r.bankAccounts.list(), invoices: r.invoices.list(), payments: r.payments.list(), expenses: [...r.expenses.list(), ...r.expenseItems.list().map(item => ({
      ...item, month: item.expense_date.slice(0, 7), business: item.kind === 'personal' ? 0 : item.amount,
      personal: item.kind === 'personal' ? item.amount : 0,
    }))],
    transfers: r.bankTransfers.list(), bills: r.payables.list(), billPayments: r.payables.listPayments(),
    unallocatedOpening: opening, openingDate: (settings.first_month_tracked || '1970-01') + '-01',
  })
}
