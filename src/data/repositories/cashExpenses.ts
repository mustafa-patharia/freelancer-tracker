import type { DbClient } from '../db'
import type { ExpenseRow } from '../types'
import { createExpenseItemsRepository } from './expenseItems'
import { createExpensesRepository } from './expenses'
import { createPayablesRepository } from './payables'

export function listCashExpenses(db: DbClient): (ExpenseRow & { category_id?: string | null })[] {
  const payables = createPayablesRepository(db)
  const bills = new Map(payables.list().map(bill => [bill.id, bill]))
  const payments = payables.listPayments().flatMap(payment => {
    const bill = bills.get(payment.bill_id)
    if (!bill) return []
    return [{
      ...payment, month: payment.payment_date.slice(0, 7), notes: bill.description,
      business: bill.kind === 'business' ? payment.amount : 0,
      personal: bill.kind === 'personal' ? payment.amount : 0,
    }]
  })
  const items = createExpenseItemsRepository(db).list().map(item => ({
    ...item, month: item.expense_date.slice(0, 7), notes: item.description,
    business: item.kind !== 'personal' ? item.amount : 0, personal: item.kind === 'personal' ? item.amount : 0,
  }))
  return [...createExpensesRepository(db).list(), ...payments, ...items]
}
