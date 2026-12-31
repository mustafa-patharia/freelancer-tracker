import { calculateInvoice, type Currency } from '../domain'
import { billableAmount } from '../domain/projectCosts'
import type { DbClient } from './db'
import type { Repositories } from './repositories'
import { listCashExpenses } from './repositories/cashExpenses'
import type { ExpenseItemRow, MoneyInRow, PaymentRow } from './types'

export type ExpenseStatus = 'Paid' | 'Refunded' | 'Unbilled' | 'Invoiced' | 'Reimbursed' | 'Recoverable' | 'Payable' | 'Settled'
export interface ExpenseStanding {
  status: ExpenseStatus
  refunded: number
  /** Still open, in dueCurrency. */
  due: number
  dueCurrency: Currency
}

function standings(repos: Repositories, expenses: ExpenseItemRow[], moneyIn: MoneyInRow[], balances: ReturnType<Repositories['people']['balances']>) {
  const refunded = new Map<string, number>()
  for (const row of moneyIn) if (row.expense_id) refunded.set(row.expense_id, (refunded.get(row.expense_id) ?? 0) + row.amount)
  const payments = new Map<string, PaymentRow[]>()
  for (const row of repos.payments.list()) {
    const group = payments.get(row.invoice_id) ?? []
    group.push(row)
    payments.set(row.invoice_id, group)
  }
  const paid = new Set(repos.invoices.list().filter(row => calculateInvoice(row, payments.get(row.id) ?? []).status === 'PAID').map(row => row.id))
  const remaining = new Map([...balances].map(([id, totals]) => [id, { ...totals }]))
  const result = new Map<string, ExpenseStanding>()
  for (const expense of expenses) {
    const amount = refunded.get(expense.id) ?? 0
    const standing: ExpenseStanding = { status: 'Paid', refunded: amount, due: 0, dueCurrency: expense.currency }
    if (amount >= expense.amount && !expense.invoice_id) {
      standing.status = 'Refunded'
    } else if (expense.kind === 'project' && expense.cost_treatment === 'excluded' && expense.project_currency) {
      standing.dueCurrency = expense.project_currency
      if (!expense.invoice_id) {
        standing.status = 'Unbilled'
        standing.due = billableAmount(expense, amount)
      } else if (paid.has(expense.invoice_id)) {
        standing.status = 'Reimbursed'
      } else {
        standing.status = 'Invoiced'
        standing.due = expense.billed_amount ?? expense.project_amount ?? 0
      }
    } else {
      const person = expense.for_person_id ?? expense.paid_by_person_id
      if (person) {
        const sign = expense.for_person_id ? 1 : -1
        const totals = remaining.get(person)
        const balance = totals?.[expense.currency] ?? 0
        standing.due = Math.min(expense.amount, Math.max(0, sign * balance))
        if (totals) totals[expense.currency] = balance - sign * standing.due
        standing.status = standing.due === 0 ? 'Settled' : expense.for_person_id ? 'Recoverable' : 'Payable'
      }
    }
    result.set(expense.id, standing)
  }
  return result
}

export function expenseStandings(repos: Repositories): Map<string, ExpenseStanding> {
  const expenses = repos.expenseItems.list(), moneyIn = repos.moneyIn.list()
  return standings(repos, expenses, moneyIn, repos.people.balances(expenses, moneyIn))
}

export interface ExpenseOverview {
  business: number
  personal: number
  net: number
  unbilled: { amount: number; projects: { project_id: string; amount: number; count: number }[]; count: number }
  invoiced: { amount: number; invoice_ids: string[] }
  recoverable: { amount: number; person_ids: string[] }
  payable: { amount: number; bill_ids: string[]; person_ids: string[]; next_due: string | null }
}

export function expenseOverview(db: DbClient, repos: Repositories, currency: Currency, month: string | null): ExpenseOverview {
  const expenses = repos.expenseItems.list(), moneyIn = repos.moneyIn.list()
  const bills = repos.payables.list(), billPayments = repos.payables.listPayments()
  const balances = repos.people.balances(expenses, moneyIn)
  const standingById = standings(repos, expenses, moneyIn, balances)
  const result: ExpenseOverview = {
    business: 0, personal: 0, net: 0, unbilled: { amount: 0, projects: [], count: 0 },
    invoiced: { amount: 0, invoice_ids: [] }, recoverable: { amount: 0, person_ids: [] },
    payable: { amount: 0, bill_ids: [], person_ids: [], next_due: null },
  }
  for (const row of listCashExpenses(db, { expenses, moneyIn, bills, billPayments })) {
    if (row.currency !== currency || (month !== null && row.month !== month) || row.client_billable) continue
    result.business += row.business
    result.personal += row.personal
  }
  result.net = result.business + result.personal

  const projects = new Map<string, ExpenseOverview['unbilled']['projects'][number]>()
  const invoices = new Set<string>()
  for (const expense of expenses) {
    const standing = standingById.get(expense.id)!
    if (standing.dueCurrency !== currency || standing.due <= 0) continue
    if (standing.status === 'Unbilled' && expense.project_id) {
      const project = projects.get(expense.project_id) ?? { project_id: expense.project_id, amount: 0, count: 0 }
      project.amount += standing.due
      project.count++
      projects.set(project.project_id, project)
      result.unbilled.amount += standing.due
      result.unbilled.count++
    }
    if (standing.status === 'Invoiced' && expense.invoice_id) {
      invoices.add(expense.invoice_id)
      result.invoiced.amount += standing.due
    }
  }
  result.unbilled.projects = [...projects.values()]
  result.invoiced.invoice_ids = [...invoices]
  for (const [id, totals] of balances) {
    const balance = totals[currency] ?? 0
    if (balance > 0) {
      result.recoverable.amount += balance
      result.recoverable.person_ids.push(id)
    }
    if (balance < 0) {
      result.payable.amount -= balance
      result.payable.person_ids.push(id)
    }
  }
  const paidByBill = new Map<string, number>()
  for (const row of billPayments) paidByBill.set(row.bill_id, (paidByBill.get(row.bill_id) ?? 0) + row.amount)
  for (const bill of bills) {
    const due = bill.amount - (paidByBill.get(bill.id) ?? 0)
    if (bill.currency !== currency || due <= 0) continue
    result.payable.amount += due
    result.payable.bill_ids.push(bill.id)
    if (bill.due_date && (!result.payable.next_due || bill.due_date < result.payable.next_due)) result.payable.next_due = bill.due_date
  }
  return result
}
