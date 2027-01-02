import { readBankActivity } from '../data/repositories/bankActivity'
import { listCashExpenses } from '../data/repositories/cashExpenses'
import { readMoneyJournal } from '../data/repositories/moneyJournal'
import { accountReport, calculateInvoice, type Currency } from '../domain'
import { businessState, inRange, invoiceTax, named, purchaseGst, sum, type Named } from './shared'
import { daysBetween, monthEnd } from './period'
import { date, money, number, percent, text } from './columns'
import type { ReportBody, ReportInput, Row, Table } from './types'

/** From the ledger, so it always agrees with it. GST collected or claimed back is not income or cost. */
export function profitAndLoss(input: ReportInput): ReportBody {
  const { repos, db, currency } = input, income = named(), costs = named()
  const items = new Map(repos.expenseItems.list().map(row => [row.id, row])), moneyIn = new Map(repos.moneyIn.list().map(row => [row.id, row]))
  const categories = new Map(repos.expenseCategories.list().map(row => [row.id, row.name])), category = (id?: string | null) => categories.get(id ?? '') ?? 'No Category'
  const incomeNames: Record<string, string> = { 'billed-revenue': 'Invoiced Sales', 'expense-reimbursement': 'Expenses Billed to Customers', 'bonus-revenue': 'Extra Payments', 'other-income': 'Other Income', 'short-pay-adjustment': 'Accepted Shortfalls' }
  for (const entry of readMoneyJournal(db)) {
    if (!inRange(entry.date, input)) continue
    const [kind, id = ''] = entry.source.split(':')
    for (const line of entry.lines) {
      if (line.currency !== currency) continue
      const name = incomeNames[line.account]
      if (name) income.add(name, line.credit - line.debit)
      if (line.account !== 'business-expense' && line.account !== 'project-expense') continue
      const item = kind === 'expense' ? items.get(id) : items.get(moneyIn.get(id)?.expense_id ?? '')
      costs.add(kind === 'bill' ? 'Vendor Bills' : item ? category(item.category_id) : kind === 'expense' ? 'Monthly Totals' : 'No Category', line.debit - line.credit)
    }
  }
  const state = businessState(repos)
  const salesGst = sum(repos.invoices.list().filter(row => row.currency === currency && inRange(row.invoice_date, input)), row => invoiceTax(row, state)?.gst ?? 0)
  const paidGst = sum(purchaseGst(input), row => row.gst)
  if (salesGst) income.add('Less GST on Sales', -salesGst)
  if (paidGst) costs.add('Less GST Paid on Purchases', -paidGst)
  const earned = income.total(), spent = costs.total()
  return {
    summary: [{ label: 'Income', value: earned, kind: 'money' }, { label: 'Expenses', value: spent, kind: 'money' }, { label: earned < spent ? 'Net Loss' : 'Net Profit', value: Math.abs(earned - spent), kind: 'money', strong: true }],
    tables: [lines('Income', income), lines('Expenses', costs)],
    notes: ['Income counts on the invoice date and a bill on its bill date, paid or not. Personal spending is left out.'],
  }
}
const lines = (title: string, values: Named): Table => ({ title, columns: [text('Item'), money('Amount')], rows: values.rows().map(([name, amount]) => ({ cells: [name, amount] })), total: ['Total', values.total()] })

export function cashFlow({ repos, db, from, to, accounts }: ReportInput): ReportBody {
  const ids = new Set(accounts.map(row => row.id)), currency = accounts[0]?.currency, expenses = listCashExpenses(db)
  const report = accountReport(accounts, repos.payments.list(), expenses, repos.bankTransfers.list())
  const months = report.months.filter(row => row.month >= from.slice(0, 7) && row.month <= to.slice(0, 7))
  const opening = report.balance - sum(report.months.filter(row => row.month >= from.slice(0, 7)), row => row.change)
  const into = (row: typeof months[number]) => row.received + row.income + row.from_others + row.incoming, out = (row: typeof months[number]) => row.business + row.personal + row.for_others + row.outgoing
  const parts = [['Client Payments', 'received', 1], ['Other Income', 'income', 1], ['Repayments and Advances', 'from_others', 1], ['Transfers In', 'incoming', 1],
    ['Business and Project Costs', 'business', -1], ['Personal Spending', 'personal', -1], ['Recoverable Expenses', 'for_others', -1], ['Transfers Out', 'outgoing', -1]] as const
  const during = (row: { month: string }) => row.month >= from.slice(0, 7) && row.month <= to.slice(0, 7)
  const others = sum(expenses.filter(row => row.paid_by_person_id && row.currency === currency && during(row)), row => row.business + row.personal)
  const loose = expenses.some(row => !row.bank_account_id && !row.paid_by_person_id && row.currency === currency && during(row) && (row.business || row.personal))
  return {
    summary: [{ label: 'Opening Balance', value: opening, kind: 'money' },
      ...parts.map(([label, key, sign]) => ({ label, value: sign * sum(months, row => row[key]), kind: 'money' as const })).filter(row => row.value),
      { label: 'Closing Balance', value: opening + sum(months, row => row.change), kind: 'money', strong: true }],
    tables: [{ title: 'Month by Month', columns: [text('Month'), money('Money In'), money('Money Out'), money('Closing Balance')],
      rows: months.map(row => ({ cells: [monthName(row.month), into(row), out(row), row.closing] })),
      total: ['Total', sum(months, into), sum(months, out), opening + sum(months, row => row.change)] }],
    notes: [...(ids.size > 1 ? ['Transfers between these accounts are left out.'] : []), ...(others ? ['Spending that other people paid for you is left out, because no account changed.'] : []),
      ...(loose ? ['Some older spending has no account, so it is not in this report.'] : [])],
  }
}
const monthName = (month: string) => new Date(month + '-01T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

export function accountStatement({ db, from, to, accounts }: ReportInput): ReportBody {
  const names = new Map(accounts.map(row => [row.id, row.nickname || row.bank_name])), many = accounts.length > 1
  const activity = accounts.flatMap(account => readBankActivity(db, account.id).map(row => ({ ...row, account: names.get(account.id)!, day: row.date.length === 7 ? monthEnd(row.date) : row.date })))
    .sort((a, b) => a.day.localeCompare(b.day) || a.key.localeCompare(b.key))
  const opening = sum(accounts, row => row.opening_balance) + sum(activity.filter(row => row.day < from), row => row.change)
  const shown = activity.filter(row => inRange(row.day, { from, to })), into = sum(shown, row => Math.max(0, row.change)), out = sum(shown, row => Math.max(0, -row.change))
  let balance = opening
  return {
    summary: [{ label: 'Opening Balance', value: opening, kind: 'money' }, { label: 'Money In', value: into, kind: 'money' }, { label: 'Money Out', value: out, kind: 'money' }, { label: 'Closing Balance', value: opening + into - out, kind: 'money', strong: true }],
    tables: [{ title: 'Transactions', moved: many ? [3, 4] : [2, 3], columns: [date('Date'), text('Description'), ...(many ? [text('Account')] : []), money('In'), money('Out'), money('Balance')],
      rows: shown.map(row => {
        balance += row.change
        return { cells: [row.day, [row.title, row.description].filter(Boolean).join(', '), ...(many ? [row.account] : []), row.change > 0 ? row.change : null, row.change < 0 ? -row.change : null, balance] }
      }), total: ['', 'Total', ...(many ? [''] : []), into, out, balance] }],
  }
}

const STATUS = { UNPAID: 'Unpaid', 'PARTIALLY PAID': 'Partially Paid', PAID: 'Paid', RECEIVED: 'Received' }
/** What an invoice still asks for in its own currency. */
function standing(input: ReportInput, invoice: ReturnType<ReportInput['repos']['invoices']['list']>[number], payments: ReturnType<ReportInput['repos']['payments']['list']>) {
  const calc = calculateInvoice(invoice, payments), left = calc.status === 'PAID' ? 0 : Math.max(0, invoice.billed_amount - calc.applied)
  return { status: STATUS[calc.status], left, received: Math.min(invoice.billed_amount, Math.max(0, calc.applied)) }
}

export function invoiceRegister(input: ReportInput): ReportBody {
  const { repos, currency } = input, customers = customerNames(input), payments = repos.payments.list()
  const rows = repos.invoices.list().filter(row => row.currency === currency && inRange(row.invoice_date, input)).reverse().map(row => ({ row, ...standing(input, row, payments) }))
  const billed = sum(rows, item => item.row.billed_amount), received = sum(rows, item => item.received), left = sum(rows, item => item.left)
  return {
    summary: [{ label: 'Invoices', value: rows.length, kind: 'number' }, { label: 'Invoiced', value: billed, kind: 'money' }, { label: 'Received', value: received, kind: 'money' }, { label: 'Balance Due', value: left, kind: 'money', strong: true }],
    tables: [{ title: 'Invoices', columns: [date('Date'), text('Invoice'), text('Customer'), date('Due Date'), text('Status'), money('Total'), money('Received'), money('Balance')],
      rows: rows.map(({ row, status, received, left }) => ({ link: { path: '/invoice-detail', id: row.id }, cells: [row.invoice_date, row.code, customers(row.customer_id), row.due_date, status, row.billed_amount, received, left] })),
      total: ['', '', 'Total', '', '', billed, received, left] }],
  }
}
const customerNames = ({ repos }: ReportInput) => { const names = new Map(repos.customers.list().map(row => [row.id, row.client_name])); return (id: string | null) => names.get(id ?? '') ?? 'Customer' }

export function paymentsReceived(input: ReportInput): ReportBody {
  const { repos, currency } = input, customers = customerNames(input), invoices = new Map(repos.invoices.list().map(row => [row.id, row]))
  const accounts = new Map(repos.bankAccounts.list().map(row => [row.id, row.nickname || row.bank_name]))
  const rows = repos.payments.list().filter(row => row.status === 'Received' && row.currency === currency && !!row.date_received && inRange(row.date_received, input))
    .sort((a, b) => a.date_received!.localeCompare(b.date_received!) || a.code.localeCompare(b.code))
  const total = sum(rows, row => row.amount), extra = sum(rows, row => row.bonus_amount ?? 0), tds = sum(rows, row => row.tds_amount ?? 0)
  return {
    summary: [{ label: 'Extra Payments', value: extra, kind: 'money' as const }, { label: 'TDS Kept Back', value: tds, kind: 'money' as const }].filter(row => row.value)
      .concat({ label: 'Received', value: total, kind: 'money', strong: true } as never),
    tables: [{ title: 'Payments', columns: [date('Date'), text('Payment'), text('Customer'), text('Invoice'), text('Account'), ...(extra ? [money('Extra')] : []), ...(tds ? [money('TDS')] : []), money('Received')],
      rows: rows.map(row => { const invoice = invoices.get(row.invoice_id); return { link: invoice && { path: '/invoice-detail', id: invoice.id }, cells: [row.date_received, row.reverses_payment_id ? `${row.code}, Reversal` : row.code, customers(invoice?.customer_id ?? null), invoice?.code ?? '', accounts.get(row.bank_account_id) ?? 'Account',
        ...(extra ? [row.bonus_amount || null] : []), ...(tds ? [row.tds_amount || null] : []), row.amount] } }),
      total: ['', '', 'Total', '', '', ...(extra ? [extra] : []), ...(tds ? [tds] : []), total] }],
  }
}

const AGES = ['Not Due', '0 to 30 Days', '31 to 60 Days', '61 to 90 Days', 'Over 90 Days'] as const
type Open = { name: string; cells: [document: string, day: string, due: string | null]; left: number; link: Row['link'] }
function ageing(open: Open[], to: string, who: string, document: string, totalLabel: string): ReportBody {
  const age = (row: Open) => { const late = daysBetween(row.cells[2] ?? row.cells[1], to); return row.cells[2] && late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4 }
  const byName = new Map<string, number[]>(), totals = [0, 0, 0, 0, 0]
  for (const row of open) { const list = byName.get(row.name) ?? [0, 0, 0, 0, 0], at = age(row); list[at]! += row.left; totals[at]! += row.left; byName.set(row.name, list) }
  const total = sum(open, row => row.left)
  return {
    summary: [...AGES.map((label, index) => ({ label, value: totals[index]!, kind: 'money' as const })).filter(row => row.value), { label: totalLabel, value: total, kind: 'money', strong: true }],
    tables: [{ title: `By ${who}`, columns: [text(who), ...AGES.map(money), money('Total')], rows: [...byName].map(([name, list]) => ({ name, list, all: sum(list, value => value) })).sort((a, b) => b.all - a.all).map(({ name, list, all }) => ({ cells: [name, ...list.map(value => value || null), all] })), total: ['Total', ...totals, total] },
      { title: `Open ${document}s`, columns: [text(document), text(who), date('Date'), date('Due Date'), text('Age'), money('Balance')],
        rows: open.sort((a, b) => a.cells[1].localeCompare(b.cells[1])).map(row => ({ link: row.link, cells: [row.cells[0], row.name, row.cells[1], row.cells[2], AGES[age(row)]!, row.left] })), total: ['', 'Total', '', '', '', total] }],
    notes: [`Age counts from the due date, or from the ${document.toLowerCase()} date when there is none.`],
  }
}
export function receivablesAgeing(input: ReportInput): ReportBody {
  const { repos, currency, to } = input, customers = customerNames(input), payments = repos.payments.list().filter(row => row.date_received && row.date_received <= to)
  return ageing(repos.invoices.list().filter(row => row.currency === currency && row.invoice_date <= to).flatMap(row => {
    const { left } = standing(input, row, payments)
    return left ? [{ name: customers(row.customer_id), cells: [row.code, row.invoice_date, row.due_date] as Open['cells'], left, link: { path: '/invoice-detail', id: row.id } as const }] : []
  }), to, 'Customer', 'Invoice', 'To Collect')
}
export function payablesAgeing({ repos, currency, to }: ReportInput): ReportBody {
  const paid = named()
  for (const row of repos.payables.listPayments()) if (row.payment_date <= to) paid.add(row.bill_id, row.amount)
  return ageing(repos.payables.list().filter(row => row.currency === currency && row.bill_date <= to).flatMap(row => {
    const left = row.amount - paid.get(row.id)
    return left > 0 ? [{ name: row.vendor, cells: [row.description, row.bill_date, row.due_date] as Open['cells'], left, link: { path: '/bill-detail', id: row.id } as const }] : []
  }), to, 'Vendor', 'Bill', 'To Pay')
}

/** The customer's side of the ledger: invoices add to what they owe, receipts take from it. */
export function customerStatement({ repos, db, from, to, currency, customerId }: ReportInput): ReportBody {
  const invoices = new Map(repos.invoices.list().filter(row => row.customer_id === customerId).map(row => [row.id, row])), payments = new Map(repos.payments.list().map(row => [row.id, row]))
  const rows: { day: string; what: string; invoice: string; change: number }[] = []
  for (const entry of readMoneyJournal(db)) {
    const [kind, id = ''] = entry.source.split(':'), payment = payments.get(id), invoice = invoices.get(payment?.invoice_id ?? id)
    if (!invoice) continue
    const change = sum(entry.lines.filter(line => line.account === 'receivables' && line.currency === currency), line => line.debit - line.credit)
    if (!change) continue
    const what = kind === 'invoice' ? `Invoice ${invoice.code}` : kind === 'short-pay' ? `Shortfall accepted, ${invoice.code}` : `${kind === 'receipt' ? 'Payment' : 'Payment reversed'} ${payment?.code ?? ''}, ${invoice.code}${payment?.tds_amount ? ', with TDS' : ''}`
    rows.push({ day: entry.date, what, invoice: invoice.id, change })
  }
  rows.sort((a, b) => a.day.localeCompare(b.day))
  const opening = sum(rows.filter(row => row.day < from), row => row.change), shown = rows.filter(row => inRange(row.day, { from, to }))
  const billed = sum(shown, row => Math.max(0, row.change)), paid = sum(shown, row => Math.max(0, -row.change))
  let balance = opening
  return {
    summary: [{ label: 'Opening Balance', value: opening, kind: 'money' }, { label: 'Invoiced', value: billed, kind: 'money' }, { label: 'Paid', value: paid, kind: 'money' }, { label: 'Balance Due', value: opening + billed - paid, kind: 'money', strong: true }],
    tables: [{ title: 'Transactions', moved: [2, 3], columns: [date('Date'), text('Description'), money('Invoiced'), money('Paid'), money('Balance')],
      rows: shown.map(row => { balance += row.change; return { link: { path: '/invoice-detail', id: row.invoice }, cells: [row.day, row.what, row.change > 0 ? row.change : null, row.change < 0 ? -row.change : null, balance] } }), total: ['', 'Total', billed, paid, balance] }],
  }
}

export function salesByCustomer(input: ReportInput): ReportBody {
  const { repos, currency } = input, names = customerNames(input), payments = repos.payments.list(), customers = new Map<string, { count: number; billed: number; received: number; left: number }>()
  for (const row of repos.invoices.list()) {
    if (row.currency !== currency || !inRange(row.invoice_date, input)) continue
    const now = standing(input, row, payments), item = customers.get(row.customer_id) ?? { count: 0, billed: 0, received: 0, left: 0 }
    item.count++; item.billed += row.billed_amount; item.received += now.received; item.left += now.left
    customers.set(row.customer_id, item)
  }
  const rows = [...customers].sort((a, b) => b[1].billed - a[1].billed), list = rows.map(row => row[1]), billed = sum(list, row => row.billed)
  return {
    summary: [{ label: 'Customers', value: rows.length, kind: 'number' }, { label: 'Invoiced', value: billed, kind: 'money', strong: true }],
    tables: [{ title: 'Customers', columns: [text('Customer'), number('Invoices'), percent('Share'), money('Received'), money('Balance'), money('Invoiced')],
      rows: rows.map(([id, row]) => ({ cells: [names(id), row.count, billed ? row.billed / billed : 0, row.received, row.left, row.billed] })), total: ['Total', sum(list, row => row.count), '', sum(list, row => row.received), sum(list, row => row.left), billed] }],
  }
}

export function transfersAndExchange({ repos, from, to }: ReportInput): ReportBody {
  const names = new Map(repos.bankAccounts.list().map(row => [row.id, row.nickname || row.bank_name]))
  const rows = repos.bankTransfers.list().filter(row => inRange(row.transfer_date, { from, to })).sort((a, b) => a.transfer_date.localeCompare(b.transfer_date))
  const pairs = new Map<string, { from: Currency; to: Currency; sent: number; received: number }>()
  for (const row of rows) if (row.from_currency !== row.to_currency) {
    const key = row.from_currency + row.to_currency, pair = pairs.get(key) ?? { from: row.from_currency, to: row.to_currency, sent: 0, received: 0 }
    pair.sent += row.sent_amount; pair.received += row.received_amount; pairs.set(key, pair)
  }
  return {
    summary: [{ label: 'Transfers', value: rows.length, kind: 'number', strong: true }],
    tables: [...(pairs.size ? [{ title: 'Exchanged', columns: [text('Currencies'), number('Average Rate'), money('Sent'), money('Received')],
      rows: [...pairs.values()].map(pair => ({ cells: [`${pair.from} to ${pair.to}`, Number((pair.received / pair.sent).toFixed(4)), { amount: pair.sent, currency: pair.from }, { amount: pair.received, currency: pair.to }] })) }] : []),
    { title: 'Transfers', columns: [date('Date'), text('From'), text('To'), number('Rate'), money('Sent'), money('Received')],
      rows: rows.map(row => ({ cells: [row.transfer_date, names.get(row.from_bank_id) ?? 'Account', names.get(row.to_bank_id) ?? 'Account', row.from_currency === row.to_currency ? null : row.exchange_rate, { amount: row.sent_amount, currency: row.from_currency }, { amount: row.received_amount, currency: row.to_currency }] })) }],
  }
}
