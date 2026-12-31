import type { MonthlyReport } from './dashboard'
import { calculateInvoice } from './invoice'
import { calculateService } from './service'
import type { CalculatedPayment, Currency, Invoice, MinorUnits, Project, Service, ServiceTimeLog } from './types'

export type AttentionKind = 'payment' | 'invoice' | 'project' | 'service' | 'bill'

export interface AttentionItem {
  kind: AttentionKind
  id: string
  title: string
  subtitle: string
  currency?: Currency
  amount?: MinorUnits
  ageDays?: number
}

export function attentionItems({ today, payments, invoices, projects, services, logs, bills = [] }: {
  today: string
  payments: readonly CalculatedPayment[]
  invoices: readonly Invoice[]
  projects: readonly Project[]
  services: readonly Service[]
  logs: readonly ServiceTimeLog[]
  bills?: readonly { id: string; vendor: string; description: string; due_date: string | null; currency: Currency; outstanding: number }[]
}): AttentionItem[] {
  const pending = payments
    .filter(payment => payment.status === 'Pending' && payment.voided_at == null && payment.reverses_payment_id == null)
    .map((payment): AttentionItem => ({
      kind: 'payment', id: payment.id, title: payment.code, subtitle: 'Pending payment',
      currency: payment.currency, amount: payment.amount,
    }))

  const aged: (AttentionItem & { ageDays: number })[] = []
  const todayUtc = Date.parse(today)
  for (const invoice of invoices) {
    // ISO calendar dates are UTC here so daylight saving changes cannot skew the day count.
    const ageDays = (todayUtc - Date.parse(invoice.invoice_date)) / 86_400_000
    if (!(ageDays >= 30)) continue
    const calculation = calculateInvoice(invoice, payments)
    if (calculation.status !== 'PAID') {
      aged.push({
        kind: 'invoice', id: invoice.id, title: invoice.code, subtitle: `${ageDays} days since invoicing`,
        currency: calculation.paid_currency, amount: calculation.receivable, ageDays,
      })
    }
  }
  aged.sort((a, b) => b.ageDays - a.ageDays || a.id.localeCompare(b.id))

  const unpricedProjects = projects
    .filter(project => (project.status === 'In Progress' || project.status === 'Completed') &&
      (project.fixed_fee == null && (project.agreed_hours == null || project.rate_per_hour == null)))
    .map((project): AttentionItem => ({
      kind: 'project', id: project.id, title: project.name, subtitle: 'Missing project price',
      currency: project.contract_currency ?? undefined,
    }))

  const unpricedServices = services
    .filter(service => calculateService(service, logs).amount == null)
    .map((service): AttentionItem => ({
      kind: 'service', id: service.id, title: service.description, subtitle: 'Service amount unavailable',
      currency: service.currency,
    }))

  const dueBills = bills.filter(bill => bill.outstanding > 0 && bill.due_date != null && bill.due_date <= today)
    .map((bill): AttentionItem => ({
      kind: 'bill', id: bill.id, title: bill.vendor,
      subtitle: bill.due_date === today ? 'Bill due today' : 'Overdue bill · ' + bill.due_date,
      currency: bill.currency, amount: bill.outstanding,
    }))
  const byTitle = (a: AttentionItem, b: AttentionItem) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
  return [...dueBills.sort(byTitle), ...pending.sort(byTitle), ...aged, ...unpricedProjects.sort(byTitle), ...unpricedServices.sort(byTitle)]
}

export function previousMonth(month: string) {
  const date = new Date(`${month}-01T00:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() - 1)
  return date.toISOString().slice(0, 7)
}

function changePct(current: number, previous: number) {
  return previous === 0 ? null : (current - previous) / Math.abs(previous) * 100
}

/** Reports must all be for the same currency. Compare adjacent calendar months. */
export function monthComparison(months: readonly MonthlyReport[], month: string) {
  const current = months.find(report => report.month === month)
  const priorMonth = previousMonth(month)
  const previous = months.find(report => report.month === priorMonth)
  const income = current?.income ?? 0
  const expenses = current?.expenses ?? 0
  const previousIncome = previous?.income ?? 0
  const previousExpenses = previous?.expenses ?? 0
  return {
    income, expenses, previousIncome, previousExpenses,
    incomeChangePct: changePct(income, previousIncome),
    expensesChangePct: changePct(expenses, previousExpenses),
  }
}

/** Skip the current month if it is empty. Any earlier gap breaks the streak. */
export function onTrackStreak(months: readonly MonthlyReport[], through: string) {
  const byMonth = new Map(months.map(report => [report.month, report]))
  const current = byMonth.get(through)
  let month = !current || (current.status === '–' && current.income === 0 && current.expenses === 0)
    ? previousMonth(through) : through
  let count = 0
  while (byMonth.get(month)?.status === 'On track') {
    count++
    month = previousMonth(month)
  }
  return count
}

export const CHART_PERIODS = ['6M', '12M', 'Year'] as const
export type ChartPeriod = typeof CHART_PERIODS[number]

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

export function shortMonthLabel(month: string) {
  return SHORT_MONTHS[Number(month.slice(5, 7)) - 1] ?? ''
}

/** Pass reports for one currency. Year runs from January through the selected calendar month. */
export function buildChartSeries(reports: readonly MonthlyReport[], period: ChartPeriod, through: string) {
  const byMonth = new Map(reports.map(report => [report.month, report]))
  const count = period === 'Year' ? Number(through.slice(5, 7)) : period === '12M' ? 12 : 6
  const series = []
  let month = through
  for (let index = 0; index < count; index++) {
    const report = byMonth.get(month)
    series.push({ month, label: shortMonthLabel(month), income: report?.income ?? 0, expenses: report?.expenses ?? 0 })
    month = previousMonth(month)
  }
  return series.reverse()
}

/** Selected-account cash activity for a calendar month. Project cost is part of business
 * spending, not another addition to it; transfers change cash but never earnings. */
export function bankMonthInsights(input: {
  bankId: string
  month: string
  currency: Currency
  payments: readonly (CalculatedPayment & { bank_account_id: string })[]
  expenses: readonly { bank_account_id: string | null; month: string; currency: Currency; business: number; personal: number; income?: number; for_others?: number; from_others?: number; project_refund?: number }[]
  projectExpenses: readonly { bank_account_id: string | null; expense_date: string; currency: Currency; kind: string; amount: number }[]
  transfers: readonly { from_bank_id: string; to_bank_id: string; transfer_date: string; sent_amount: number; received_amount: number }[]
}) {
  const {bankId, month, currency, payments, expenses, projectExpenses, transfers} = input
  const spent = expenses.filter(e => e.bank_account_id === bankId && e.currency === currency && e.month === month)
  const business = spent.reduce((sum, e) => sum + e.business, 0)
  const personal = spent.reduce((sum, e) => sum + e.personal, 0)
  const project = projectExpenses.filter(e => e.bank_account_id === bankId && e.currency === currency && e.kind === 'project' && e.expense_date.slice(0, 7) === month).reduce((sum, e) => sum + e.amount, 0)
    - spent.reduce((sum, e) => sum + (e.project_refund ?? 0), 0)
  const income = spent.reduce((sum, e) => sum + (e.income ?? 0), 0)
  const others = spent.reduce((sum, e) => sum + (e.from_others ?? 0) - (e.for_others ?? 0), 0)
  const receipts = payments.filter(p => p.bank_account_id === bankId && p.currency === currency && p.status === 'Received' && p.date_received?.slice(0, 7) === month).reduce((sum, p) => sum + p.amount, 0)
  const moving = transfers.filter(t => t.transfer_date.slice(0, 7) === month)
  const incoming = moving.filter(t => t.to_bank_id === bankId).reduce((sum, t) => sum + t.received_amount, 0)
  const outgoing = moving.filter(t => t.from_bank_id === bankId).reduce((sum, t) => sum + t.sent_amount, 0)
  const total = business + personal
  return { business: business - project, project, personal, total, receipts, income, others, incoming, outgoing, cashChange: receipts + income - total + others + incoming - outgoing }
}
