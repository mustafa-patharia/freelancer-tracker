import type { ProjectCalculation } from './project'
import { CURRENCIES, PROJECT_STATUSES } from './types'
import type { CalculatedPayment, Currency, CurrencyTotals, Expense, MinorUnits, Project } from './types'

function add(totals: CurrencyTotals, currency: Currency | null, amount: MinorUnits | null) {
  if (currency == null || amount == null) return
  totals[currency] = (totals[currency] ?? 0) + amount
}

/** Currencies present in any of the totals, in the app's currency order. */
export function currenciesIn(...totals: readonly CurrencyTotals[]): Currency[] {
  return CURRENCIES.filter(currency => totals.some(total => total[currency] != null))
}

export interface PortfolioProject {
  project: Pick<Project, 'category_id' | 'status'>
  calculation: ProjectCalculation
}

function summarizeCategory(projects: readonly PortfolioProject[]) {
  const totals = {
    committed_count: 0,
    committed: {} as CurrencyTotals,
    received: {} as CurrencyTotals,
    left_to_collect: {} as CurrencyTotals,
    pipeline: {} as CurrencyTotals,
  }
  for (const { calculation } of projects) {
    const { currency } = calculation
    add(totals.received, currency, calculation.received)
    if (calculation.counts_as === 'Committed') {
      totals.committed_count++
      add(totals.committed, currency, calculation.expected)
      add(totals.left_to_collect, currency, calculation.balance)
    }
    if (calculation.counts_as === 'Pipeline') add(totals.pipeline, currency, calculation.expected)
  }
  return totals
}

/** Project totals by category and status. Each money figure is a set of per-currency amounts. */
export function calculatePortfolio(categoryIds: readonly string[], projects: readonly PortfolioProject[]) {
  const by_category = [...new Set(categoryIds)].map(category_id => ({
    category_id,
    ...summarizeCategory(projects.filter(({ project }) => project.category_id === category_id)),
  }))
  const totals = summarizeCategory(projects)
  const by_status = PROJECT_STATUSES.map(status => {
    const matching = projects.filter(({ project }) => project.status === status)
    const value: CurrencyTotals = {}
    for (const { calculation } of matching) add(value, calculation.currency, calculation.expected)
    return { status, count: matching.length, value }
  })
  return { by_category, totals, by_status }
}

export interface MonthlyReport {
  month: string
  currency: Currency
  income: MinorUnits
  business_expenses: MinorUnits
  personal_expenses: MinorUnits
  expenses: MinorUnits
  left_over: MinorUnits
  added_to_savings: MinorUnits
  taken_from_savings: MinorUnits
  savings_balance: MinorUnits
  status: '–' | 'On track' | 'Overspent'
}

/** Month-by-month income, expenses and savings for one currency. Other currencies never mix in. */
export function calculateMonthlyReport(
  firstMonth: string, throughMonth: string, currency: Currency, openingSavings: MinorUnits,
  payments: readonly CalculatedPayment[], expenses: readonly Expense[],
): MonthlyReport[] {
  const months: MonthlyReport[] = []
  const monthlyIncome = new Map<string, MinorUnits>()
  for (const payment of payments) {
    if (payment.status !== 'Received' || !payment.date_received || payment.currency !== currency) continue
    const month = payment.date_received.slice(0, 7)
    monthlyIncome.set(month, (monthlyIncome.get(month) ?? 0) + payment.amount)
  }
  const expenseByMonth = new Map<string, { personal: number; business: number; others: number }>()
  for (const expense of expenses) {
    if (expense.currency !== currency) continue
    const total = expenseByMonth.get(expense.month) ?? { personal: 0, business: 0, others: 0 }
    total.personal += expense.personal
    total.business += expense.business
    // Money between you and someone else changes what you hold, not what you earned or spent.
    total.others += (expense.from_others ?? 0) - (expense.for_others ?? 0)
    if (expense.income) monthlyIncome.set(expense.month, (monthlyIncome.get(expense.month) ?? 0) + expense.income)
    expenseByMonth.set(expense.month, total)
  }
  let savings_balance = openingSavings
  const date = new Date(`${firstMonth}-01T00:00:00Z`)
  const end = new Date(`${throughMonth}-01T00:00:00Z`)
  while (date <= end) {
    const month = date.toISOString().slice(0, 7)
    const income = monthlyIncome.get(month) ?? 0
    const expense = expenseByMonth.get(month)
    const business_expenses = expense?.business ?? 0
    const personal_expenses = expense?.personal ?? 0
    const expenses = business_expenses + personal_expenses
    const left_over = income - expenses
    savings_balance += left_over + (expense?.others ?? 0)
    months.push({
      month, currency, income, business_expenses, personal_expenses, expenses, left_over,
      added_to_savings: Math.max(0, left_over),
      taken_from_savings: Math.max(0, -left_over),
      savings_balance,
      status: income + expenses === 0 ? '–' : left_over >= 0 ? 'On track' : 'Overspent',
    })
    date.setUTCMonth(date.getUTCMonth() + 1)
  }
  return months
}

/**
 * One card per currency: what came in, what went out and what is left, in that currency only.
 * A currency appears once it has a payment, an expense, an opening balance or project money.
 */
export function calculateDashboard(input: {
  payments: readonly CalculatedPayment[]
  expenses: readonly Expense[]
  opening_savings: CurrencyTotals
  months: Partial<Record<Currency, readonly MonthlyReport[]>>
  portfolio: ReturnType<typeof calculatePortfolio>
  /** Data-check messages for payments, excluding invoice checks. */
  payment_data_checks: readonly string[]
}) {
  const { payments, expenses, portfolio } = input
  const received: CurrencyTotals = {}
  const pending: CurrencyTotals = {}
  for (const payment of payments) {
    add(payment.status === 'Received' ? received : pending, payment.currency, payment.amount)
  }
  const business: CurrencyTotals = {}
  const personal: CurrencyTotals = {}
  for (const expense of expenses) {
    add(business, expense.currency, expense.business)
    add(personal, expense.currency, expense.personal)
    if (expense.income) add(received, expense.currency, expense.income)
  }
  const { left_to_collect, pipeline } = portfolio.totals
  const currencies = currenciesIn(received, pending, business, personal, input.opening_savings, left_to_collect, pipeline)
  const cards = currencies.map(currency => {
    const income_received = received[currency] ?? 0
    const business_expenses = business[currency] ?? 0
    const personal_expenses = personal[currency] ?? 0
    const total_expenses = business_expenses + personal_expenses
    const left_over = income_received - total_expenses
    const opening = input.opening_savings[currency] ?? 0
    return {
      currency, income_received, business_expenses, personal_expenses, expenses: total_expenses, left_over,
      coverage: total_expenses === 0 ? '–' as const : income_received / total_expenses,
      savings_balance: input.months[currency]?.at(-1)?.savings_balance ?? opening,
      verdict: total_expenses === 0 ? 'No Expenses' : left_over >= 0 ? 'Within income' : 'Overspending',
      pending_income: pending[currency] ?? 0,
      left_to_collect: left_to_collect[currency] ?? 0,
      pipeline: pipeline[currency] ?? 0,
    }
  })
  return { cards, rows_to_review: input.payment_data_checks.filter(Boolean).length }
}

/** What was spent on each category in one currency, largest first. Everything without a category is one last line, so the lines add up to all spending. */
export function spendingByCategory(
  expenses: readonly (Expense & { category_id?: string | null })[], categories: readonly { id: string; name: string }[],
  currency: Currency, firstMonth: string, throughMonth: string,
): { name: string | null; amount: MinorUnits }[] {
  const names = new Map(categories.map(row => [row.id, row.name]))
  const totals = new Map<string | null, MinorUnits>()
  for (const expense of expenses) {
    if (expense.currency !== currency || expense.month < firstMonth || expense.month > throughMonth) continue
    const name = names.get(expense.category_id ?? '') ?? null
    totals.set(name, (totals.get(name) ?? 0) + expense.business + expense.personal)
  }
  return [...totals].map(([name, amount]) => ({ name, amount })).filter(row => row.amount !== 0)
    .sort((a, b) => Number(a.name == null) - Number(b.name == null) || b.amount - a.amount)
}
