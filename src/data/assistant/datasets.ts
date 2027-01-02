import { bankLedger, calculateInvoice, calculateMonthlyReport, calculateProject, calculateQuotation, calculateService, invoiceProjectIds, quotationStanding, CURRENCIES, type Currency } from '../../domain'
import type { DbClient } from '../db'
import { createRepositories, getLegacyOpeningBalance } from '../repositories'
import { listCashExpenses } from '../repositories/cashExpenses'

export type Cell = string | number | null
export type DataRow = Record<string, Cell>
interface Dataset {
  about: string
  /** The field that date filters use. */
  date?: string
  text: readonly string[]
  /** Stored in minor units, and always next to a `currency`. */
  money: readonly string[]
  numbers: readonly string[]
}

/**
 * Everything the assistant can look at. `readDataset` copies only these fields, so account numbers, IBAN, UPI, tax IDs,
 * addresses, emails, phone numbers, receipts and keys never leave the phone. Keep it that way when adding one.
 */
export const DATASETS = {
  monthly_summary: { about: 'Income, spending and what was left for each month and currency. Transfers between own accounts are not counted.', date: 'month', text: ['month', 'currency'], money: ['income', 'business_spending', 'personal_spending', 'total_spending', 'left_over'], numbers: [] },
  payments: { about: 'Money received from customers. A reversal is a negative amount.', date: 'date', text: ['date', 'month', 'year', 'code', 'customer', 'project', 'category', 'account', 'invoice', 'currency'], money: ['amount'], numbers: [] },
  spending: { about: 'Your own spending: dated expenses, monthly totals and vendor bill payments. A refund is a negative amount. paid_by is a person who paid instead of an account.', date: 'month', text: ['date', 'month', 'year', 'description', 'type', 'category', 'project', 'account', 'paid_by', 'currency'], money: ['amount'], numbers: [] },
  other_income: { about: 'Money that came in without an invoice and counts as income, such as interest and cashback.', date: 'date', text: ['date', 'month', 'year', 'description', 'account', 'currency'], money: ['amount'], numbers: [] },
  people: { about: 'People you pay for, or who pay for you, with what is still open. direction says who owes whom. None of this is income or spending.', text: ['name', 'direction', 'currency'], money: ['amount'], numbers: [] },
  invoices: { about: 'Invoices, with what is still to be paid. Each record also shows days_old.', date: 'date', text: ['date', 'month', 'year', 'code', 'customer', 'project', 'status', 'currency'], money: ['billed', 'left_to_receive'], numbers: [] },
  quotations: { about: 'Quotations and additional work for customers. status is Draft, Sent, Expired, Approved or Declined. type is Quotation or Additional Work. total includes tax.', date: 'date', text: ['date', 'month', 'year', 'code', 'type', 'customer', 'project', 'work', 'status', 'valid_until', 'approved_on', 'currency'], money: ['total'], numbers: [] },
  projects: { about: 'Projects, with the quoted fee and what has been received.', date: 'start_date', text: ['start_date', 'name', 'customer', 'category', 'status', 'currency'], money: ['quoted', 'received', 'left_to_receive'], numbers: ['agreed_hours'] },
  services: { about: 'Hourly or retained services for each month.', date: 'month', text: ['month', 'description', 'customer', 'billed', 'currency'], money: ['amount'], numbers: ['hours'] },
  hours: { about: 'Logged working hours.', date: 'date', text: ['date', 'month', 'year', 'customer', 'service', 'note'], money: [], numbers: ['hours'] },
  bills: { about: 'Vendor bills, with what is still to be paid.', date: 'date', text: ['date', 'month', 'due_date', 'vendor', 'description', 'type', 'currency'], money: ['amount', 'left_to_pay'], numbers: [] },
  transfers: { about: 'Money moved between own accounts. This is not income or spending. Each record also shows exchange_rate.', date: 'date', text: ['date', 'month', 'from_account', 'to_account', 'currency', 'received_currency'], money: ['sent'], numbers: [] },
  accounts: { about: 'Bank and cash accounts, with the balance now.', text: ['name', 'kind', 'currency'], money: ['balance'], numbers: [] },
} as const satisfies Record<string, Dataset>
export type DatasetName = keyof typeof DATASETS
export const DATASET_NAMES = Object.keys(DATASETS) as DatasetName[]

const TYPES = { personal: 'Personal', freelance: 'Business', project: 'Project', business: 'Business' } as const
const month = (date: string) => date.slice(0, 7)
const day = (date: string | null) => date ? { date, month: month(date), year: date.slice(0, 4) } : { date: null, month: null, year: null }

/** Reads one dataset through the same calculations as the screens, so an answer always matches what they show. */
export function readDataset(db: DbClient, name: DatasetName, today: string): DataRow[] {
  const r = createRepositories(db)
  const accounts = r.bankAccounts.list(), account = new Map(accounts.map(row => [row.id, row.nickname || row.bank_name]))
  const customer = new Map(r.customers.list().map(row => [row.id, row.client_name]))
  const projects = r.projects.list(), project = new Map(projects.map(row => [row.id, row]))
  const category = new Map(r.categories.list().map(row => [row.id, row.name]))
  const payments = () => r.payments.list()
  const services = () => {
    const logs = r.serviceTimeLogs.list()
    return r.services.list().map(service => ({ service, calculation: calculateService(service, logs) }))
  }
  const calculatedInvoices = () => {
    const paid = payments(), billed = services().map(({ service, calculation }) => ({ id: service.id, currency: service.currency, amount: calculation.amount }))
    return r.invoices.list().map(invoice => ({ invoice, calculation: calculateInvoice(invoice, paid, billed) }))
  }

  switch (name) {
    case 'accounts': {
      const paid = payments(), spent = listCashExpenses(db), moved = r.bankTransfers.list()
      return accounts.map(row => ({ name: account.get(row.id)!, kind: row.kind === 'cash' ? 'Cash' : 'Bank', currency: row.currency, balance: bankLedger(row, paid, spent, moved).balance }))
    }
    case 'monthly_summary': {
      const paid = payments(), spent = listCashExpenses(db), through = month(today)
      return CURRENCIES.flatMap((currency: Currency) => {
        const months = [...paid.flatMap(row => row.currency === currency && row.status === 'Received' && row.date_received ? [month(row.date_received)] : []), ...spent.flatMap(row => row.currency === currency ? [row.month] : [])].sort()
        if (!months.length) return []
        const opening = accounts.filter(row => row.currency === currency).reduce((sum, row) => sum + row.opening_balance, getLegacyOpeningBalance(db, currency))
        const last = months.at(-1)! > through ? months.at(-1)! : through
        return calculateMonthlyReport(months[0]!, last, currency, opening, paid, spent).map(row => ({
          month: row.month, currency, income: row.income, business_spending: row.business_expenses, personal_spending: row.personal_expenses, total_spending: row.expenses, left_over: row.left_over }))
      })
    }
    case 'payments': {
      const invoices = new Map(r.invoices.list().map(row => [row.id, row]))
      return payments().filter(row => row.status === 'Received').map(row => {
        const invoice = invoices.get(row.invoice_id), linked = invoice ? invoiceProjectIds(invoice).flatMap(id => { const item = project.get(id); return item ? [item] : [] }) : []
        return { ...day(row.date_received), code: row.code, customer: customer.get(invoice?.customer_id ?? '') ?? null, project: linked.map(item => item.name).join(', ') || null,
          category: [...new Set(linked.flatMap(item => { const name = category.get(item.category_id ?? ''); return name ? [name] : [] }))].join(', ') || null,
          account: account.get(row.bank_account_id) ?? null, invoice: invoice?.code ?? null, currency: row.currency, amount: row.amount }
      })
    }
    case 'spending': {
      const bills = new Map(r.payables.list().map(row => [row.id, row]))
      const spentOn = new Map(r.expenseCategories.list().map(row => [row.id, row.name]))
      const person = new Map(r.people.list().map(row => [row.id, row.name]))
      const expenses = r.expenseItems.list()
      const expenseById = new Map(expenses.map(row => [row.id, row]))
      const items = expenses.filter(row => !row.for_person_id).map(row => ({ ...day(row.expense_date), description: row.description, type: TYPES[row.kind], category: spentOn.get(row.category_id ?? '') ?? null, project: project.get(row.project_id ?? '')?.name ?? null, account: account.get(row.bank_account_id ?? '') ?? null, paid_by: person.get(row.paid_by_person_id ?? '') ?? null, currency: row.currency, amount: row.amount }))
      const refunds = r.moneyIn.list().filter(row => row.kind === 'refund').map(row => {
        const expense = expenseById.get(row.expense_id ?? '')
        return { ...day(row.received_date), description: `Refund: ${row.description}`, type: TYPES[expense?.kind ?? row.refund_of ?? 'personal'], category: spentOn.get(expense?.category_id ?? '') ?? null, project: project.get(expense?.project_id ?? '')?.name ?? null, account: account.get(row.bank_account_id) ?? null, paid_by: null, currency: row.currency, amount: -row.amount }
      })
      const paidBills = r.payables.listPayments().flatMap(row => {
        const bill = bills.get(row.bill_id)
        return bill ? [{ ...day(row.payment_date), description: `${bill.vendor}: ${bill.description}`, type: TYPES[bill.kind], category: null, project: null, account: account.get(row.bank_account_id) ?? null, paid_by: null, currency: row.currency, amount: row.amount }] : []
      })
      const totals = r.expenses.list().flatMap(row => ([['Personal', row.personal], ['Business', row.business]] as const).filter(([, amount]) => amount !== 0).map(([type, amount]) => ({
        date: null, month: row.month, year: row.month.slice(0, 4), description: row.notes || 'Monthly total', type, category: null, project: null, account: account.get(row.bank_account_id ?? '') ?? null, paid_by: null, currency: row.currency, amount })))
      return [...items, ...refunds, ...paidBills, ...totals]
    }
    case 'other_income': return r.moneyIn.list().filter(row => row.kind === 'interest' || row.kind === 'other').map(row => ({ ...day(row.received_date), description: row.description,
      account: account.get(row.bank_account_id) ?? null, currency: row.currency, amount: row.amount }))
    case 'people': {
      const balances = r.people.balances()
      return r.people.list().flatMap(row => (Object.entries(balances.get(row.id) ?? {}) as [Currency, number][]).map(([currency, amount]) => ({
        name: row.name, direction: amount > 0 ? 'Receivable' : 'Payable', currency, amount: Math.abs(amount) })))
    }
    case 'invoices': return calculatedInvoices().map(({ invoice, calculation }) => ({
      ...day(invoice.invoice_date), code: invoice.code, customer: customer.get(invoice.customer_id) ?? null, project: invoiceProjectIds(invoice).map(id => project.get(id)?.name).filter(Boolean).join(', ') || null,
      status: calculation.status, currency: calculation.paid_currency, billed: calculation.paid_currency === invoice.currency ? invoice.billed_amount : invoice.alt_amount ?? null,
      left_to_receive: calculation.status === 'PAID' ? 0 : calculation.receivable, days_old: Math.round((Date.parse(today) - Date.parse(invoice.invoice_date)) / 86_400_000) }))
    case 'quotations': return r.quotations.list().map(row => ({
      ...day(row.quote_date), code: row.code, type: row.kind === 'additional' ? 'Additional Work' : 'Quotation', customer: customer.get(project.get(row.project_id)?.customer_id ?? '') ?? null, project: project.get(row.project_id)?.name ?? null,
      work: row.items.map(item => item.description).join(', '), status: quotationStanding(row, today), valid_until: row.valid_until, approved_on: row.approved_on, currency: row.currency, total: calculateQuotation(row).total }))
    case 'projects': {
      const invoices = calculatedInvoices(), paid = payments()
      return projects.map(row => {
        const { currency, expected, received, balance } = calculateProject(row, invoices, paid)
        return { start_date: row.start_date, name: row.name, customer: customer.get(row.customer_id) ?? null, category: category.get(row.category_id ?? '') ?? null, status: row.status,
          currency, quoted: expected, received: currency ? received : null, left_to_receive: balance, agreed_hours: row.agreed_hours }
      })
    }
    case 'services': {
      const billed = new Set(r.invoices.list().flatMap(row => row.service_ids))
      return services().map(({ service, calculation }) => ({ month: service.service_month, description: service.description, customer: customer.get(service.customer_id) ?? null,
        billed: billed.has(service.id) ? 'Invoiced' : 'Not invoiced', currency: service.currency, amount: calculation.amount, hours: calculation.bill_hours }))
    }
    case 'hours': {
      const service = new Map(r.services.list().map(row => [row.id, row]))
      return r.serviceTimeLogs.list().map(row => {
        const parent = service.get(row.service_id)
        return { ...day(row.work_date), customer: customer.get(parent?.customer_id ?? '') ?? null, service: parent?.description ?? null, note: row.description, hours: row.hours }
      })
    }
    case 'bills': return r.payables.list().map(row => ({ date: row.bill_date, month: month(row.bill_date), due_date: row.due_date, vendor: row.vendor, description: row.description,
      type: TYPES[row.kind], currency: row.currency, amount: row.amount, left_to_pay: r.payables.outstanding(row.id) }))
    case 'transfers': return r.bankTransfers.list().map(row => ({ date: row.transfer_date, month: month(row.transfer_date), from_account: account.get(row.from_bank_id) ?? null,
      to_account: account.get(row.to_bank_id) ?? null, currency: row.from_currency, received_currency: row.to_currency, sent: row.sent_amount, exchange_rate: row.exchange_rate }))
  }
}
