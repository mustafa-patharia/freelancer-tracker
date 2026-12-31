import type { DbClient } from '../db'
import type { BillPaymentRow, ExpenseItemRow, ExpenseRow, MoneyInRow, VendorBillRow } from '../types'
import { createExpenseItemsRepository } from './expenseItems'
import { createExpensesRepository } from './expenses'
import { createMoneyInRepository } from './moneyIn'
import { createPayablesRepository } from './payables'

/** Your own spending, or money you paid for someone else, which is not your spending. */
export function expenseParts({ kind, amount, for_person_id }: Pick<ExpenseItemRow, 'kind' | 'amount' | 'for_person_id'>) {
  return { business: kind === 'personal' ? 0 : amount, personal: kind === 'personal' && !for_person_id ? amount : 0, for_others: for_person_id ? amount : 0 }
}

export type CashExpense = ExpenseRow & {
  /** A monthly total counts on the last day of its month. */
  date: string
  category_id?: string | null
  client_billable?: boolean
  project_refund?: number
  /** Your own spending that someone else paid. No account changes. */
  paid_by_person_id?: string | null
}

/** Everything besides client payments and transfers that changes an account: spending, money in without an invoice, and money between you and someone else. A refund is negative spending. */
export function listCashExpenses(db: DbClient, loaded?: {
  expenses: readonly ExpenseItemRow[]
  moneyIn: readonly MoneyInRow[]
  bills: readonly VendorBillRow[]
  billPayments: readonly BillPaymentRow[]
}): CashExpense[] {
  const payables = createPayablesRepository(db)
  const bills = new Map((loaded?.bills ?? payables.list()).map(bill => [bill.id, bill]))
  const payments = (loaded?.billPayments ?? payables.listPayments()).flatMap(payment => {
    const bill = bills.get(payment.bill_id)
    if (!bill) return []
    return [{
      ...payment, date: payment.payment_date, month: payment.payment_date.slice(0, 7), notes: bill.description,
      business: bill.kind === 'business' ? payment.amount : 0,
      personal: bill.kind === 'personal' ? payment.amount : 0,
    }]
  })
  const expenses = loaded?.expenses ?? createExpenseItemsRepository(db).list()
  const expenseById = new Map(expenses.map(row => [row.id, row]))
  const clientBillable = (item?: ExpenseItemRow) => item?.kind === 'project' && item.cost_treatment === 'excluded'
  const items = expenses.map(item => ({
    ...item, date: item.expense_date, month: item.expense_date.slice(0, 7), notes: item.description, ...expenseParts(item), client_billable: clientBillable(item),
  }))
  const moneyIn = (loaded?.moneyIn ?? createMoneyInRepository(db).list()).map(row => {
    const expense = expenseById.get(row.expense_id ?? '')
    return {
      ...row, category_id: expense?.category_id, client_billable: clientBillable(expense),
      project_refund: expense?.kind === 'project' ? row.amount : 0, date: row.received_date, month: row.received_date.slice(0, 7), notes: row.description,
      business: row.refund_of === 'business' ? -row.amount : 0, personal: row.refund_of === 'personal' ? -row.amount : 0,
      income: row.kind === 'interest' || row.kind === 'other' ? row.amount : 0, from_others: row.person_id ? row.amount : 0,
    }
  })
  const totals = createExpensesRepository(db).list().map(row => ({ ...row, date: monthEnd(row.month) }))
  return [...totals, ...payments, ...items, ...moneyIn]
}

const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)
