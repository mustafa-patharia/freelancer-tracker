import { expenseStandings } from '../data/expenseOverview'
import { listCashExpenses } from '../data/repositories/cashExpenses'
import { calculateInvoice, calculateProject, calculateProjectCosts, calculateQuotation, calculateService, invoiceItemAmount, invoiceItems, invoiceItemsTotal, invoiceProjectIds, quotationStanding, uninvoicedFee } from '../domain'
import { date, money, number, percent, text } from './columns'
import { inRange, named, sum } from './shared'
import type { ReportBody, ReportInput } from './types'

/** Every project in this currency with its money, worked out as Project Details does. */
function projects({ repos, currency }: ReportInput) {
  const payments = repos.payments.list(), moneyIn = repos.moneyIn.list(), expenses = repos.expenseItems.list(), customers = new Map(repos.customers.list().map(row => [row.id, row.client_name]))
  const services = repos.services.list().map(row => ({ id: row.id, currency: row.currency, amount: repos.services.calculate(row.id).amount }))
  const invoices = repos.invoices.list().map(invoice => ({ invoice, calculation: calculateInvoice(invoice, payments, services) }))
  return repos.projects.list().filter(row => row.contract_currency === currency && row.status !== 'Rejected').map(project => {
    const mine = invoices.filter(({ invoice }) => invoiceProjectIds(invoice).includes(project.id)), own = expenses.filter(row => row.project_id === project.id)
    const calc = calculateProject(project, mine, payments)
    const cost = calculateProjectCosts(calc.expected, calc.received, own, mine.map(({ invoice, calculation }) => ({ billed: invoice.billed_amount, applied: calculation.applied,
      reimbursement: sum(own.filter(row => row.invoice_id === invoice.id), row => row.billed_amount ?? row.project_amount ?? 0) })), moneyIn)
    return { project, calc, cost, customer: customers.get(project.customer_id) ?? 'Customer', left: uninvoicedFee(project, calc.expected, mine) }
  })
}
export function projectProfitability(input: ReportInput): ReportBody {
  const rows = projects(input).filter(row => row.calc.received || row.cost.totalCost || row.calc.counts_as === 'Committed')
  const income = sum(rows, row => row.calc.received + row.cost.reimbursed), cost = sum(rows, row => row.cost.totalCost)
  return {
    summary: [{ label: 'Received', value: income, kind: 'money' }, { label: 'Costs', value: cost, kind: 'money' }, { label: 'Profit So Far', value: income - cost, kind: 'money', strong: true }],
    tables: [{ title: 'Projects', columns: [text('Project'), text('Customer'), text('Status'), percent('Margin'), money('Received'), money('Costs'), money('Profit')],
      rows: rows.sort((a, b) => b.cost.cashNet - a.cost.cashNet).map(({ project, customer, calc, cost }) => { const got = calc.received + cost.reimbursed; return { link: { path: '/project-detail', id: project.id }, cells: [project.name, customer, project.status, got ? cost.cashNet / got : null, got, cost.totalCost, cost.cashNet] } }),
      total: ['Total', '', '', income ? (income - cost) / income : '', income, cost, income - cost] }],
    notes: ['Counts money received and costs recorded so far. Costs billed to the customer are in Received once they are paid.'],
  }
}
export function projectBilling(input: ReportInput): ReportBody {
  const rows = projects(input).filter(row => row.calc.counts_as === 'Committed' && row.calc.expected != null).map(row => ({ ...row, agreed: row.calc.expected!, toBill: row.left ?? 0, due: row.calc.balance ?? 0 }))
  const agreed = sum(rows, row => row.agreed), toBill = sum(rows, row => row.toBill), received = sum(rows, row => row.calc.received), due = sum(rows, row => row.due)
  return {
    summary: [{ label: 'Agreed', value: agreed, kind: 'money' }, { label: 'Left to Invoice', value: toBill, kind: 'money' }, { label: 'Received', value: received, kind: 'money' }, { label: 'Left to Collect', value: due, kind: 'money', strong: true }],
    tables: [{ title: 'Projects', columns: [text('Project'), text('Customer'), text('Status'), money('Agreed'), money('Invoiced'), money('Left to Invoice'), money('Received'), money('Left to Collect')],
      rows: rows.sort((a, b) => b.due - a.due).map(row => ({ link: { path: '/project-detail', id: row.project.id }, cells: [row.project.name, row.customer, row.project.status, row.agreed, row.agreed - row.toBill, row.toBill, row.calc.received, row.due] })),
      total: ['Total', '', '', agreed, agreed - toBill, toBill, received, due] }],
  }
}

export function quotationResults(input: ReportInput): ReportBody {
  const { repos, currency, to } = input, names = new Map(repos.projects.list().map(row => [row.id, row.name]))
  const rows = repos.projects.list().flatMap(project => repos.quotations.listByProject(project.id)).filter(row => row.currency === currency && inRange(row.quote_date, input))
    .sort((a, b) => a.quote_date.localeCompare(b.quote_date)).map(row => ({ row, total: calculateQuotation(row).total, status: quotationStanding(row, to) }))
  const LABELS = [['Approved', 'Won'], ['Declined', 'Lost'], ['Expired', 'Expired'], ['Sent', 'Waiting'], ['Draft', 'Draft']] as const
  const won = rows.filter(row => row.status === 'Approved'), closed = rows.filter(row => ['Approved', 'Declined', 'Expired'].includes(row.status))
  return {
    summary: [{ label: 'Quotations', value: rows.length, kind: 'number' }, { label: 'Won', value: sum(won, row => row.total), kind: 'money' }, { label: 'Win Rate', value: closed.length ? won.length / closed.length : null, kind: 'percent', strong: true }],
    tables: [{ title: 'By Result', columns: [text('Result'), number('Quotations'), money('Value')], rows: LABELS.flatMap(([status, label]) => { const own = rows.filter(row => row.status === status); return own.length ? [{ cells: [label, own.length, sum(own, row => row.total)] }] : [] }), total: ['Total', rows.length, sum(rows, row => row.total)] },
      { title: 'Quotations', columns: [text('Quotation'), text('Project'), date('Date'), text('Result'), money('Value')], rows: rows.map(({ row, total, status }) => ({ link: { path: '/quotation-detail', id: row.id }, cells: [row.code, names.get(row.project_id) ?? 'Project', row.quote_date, LABELS.find(([key]) => key === status)![1], total] })) }],
  }
}

export function timeReport(input: ReportInput): ReportBody {
  const { repos } = input, services = new Map(repos.services.list().map(row => [row.id, row])), customers = new Map(repos.customers.list().map(row => [row.id, row.client_name])), hours = named()
  const logs = repos.serviceTimeLogs.list().filter(row => services.has(row.service_id) && inRange(row.work_date, input)).reverse()
  for (const row of logs) hours.add(row.service_id, row.hours)
  const total = tidy(hours.total()), who = (id: string) => customers.get(services.get(id)!.customer_id) ?? 'Customer'
  return {
    summary: [{ label: 'Days Worked', value: new Set(logs.map(row => row.work_date)).size, kind: 'number' }, { label: 'Hours', value: total, kind: 'number', strong: true }],
    tables: [{ title: 'By Service', columns: [text('Service'), text('Customer'), number('Hours')], rows: hours.rows().sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ link: { path: '/service-detail', id }, cells: [services.get(id)!.description, who(id), tidy(value)] })), total: ['Total', '', total] },
      { title: 'Time Logs', columns: [text('Work'), date('Date'), text('Service'), number('Hours')], rows: logs.map(row => ({ link: { path: '/service-detail', id: row.service_id }, cells: [row.description || 'Work', row.work_date, services.get(row.service_id)!.description, row.hours] })) }],
  }
}
/** Hours added together without the tail binary fractions leave. */
const tidy = (value: number) => Number(value.toFixed(3))

export function retainerUsage(input: ReportInput): ReportBody {
  const { repos, currency, from, to } = input, customers = new Map(repos.customers.list().map(row => [row.id, row.client_name])), logs = repos.serviceTimeLogs.list()
  const rows = repos.services.list().filter(row => row.currency === currency && row.hours_reserved != null && row.service_month >= from.slice(0, 7) && row.service_month <= to.slice(0, 7))
    .map(row => { const calc = calculateService(row, logs), reserved = row.hours_reserved!, used = calc.bill_hours ?? 0; return { row, reserved, used: tidy(used), left: tidy(Math.max(0, reserved - used)), over: tidy(calc.excess_hours ?? 0), fee: calc.amount } })
  const total = (key: 'reserved' | 'used' | 'left' | 'over') => tidy(sum(rows, row => row[key]))
  return {
    summary: [{ label: 'Hours Reserved', value: total('reserved'), kind: 'number' }, { label: 'Hours Used', value: total('used'), kind: 'number' }, { label: 'Used', value: total('reserved') ? total('used') / total('reserved') : null, kind: 'percent', strong: true }],
    tables: [{ title: 'Retainers', columns: [text('Service'), text('Customer'), text('Month'), number('Reserved'), number('Used'), number('Left'), number('Over'), money('Fee')],
      rows: rows.map(({ row, ...item }) => ({ link: { path: '/service-detail', id: row.id }, cells: [row.description, customers.get(row.customer_id) ?? 'Customer', row.service_month, item.reserved, item.used, item.left, item.over || null, item.fee] })), total: ['Total', '', '', total('reserved'), total('used'), total('left'), total('over'), sum(rows, row => row.fee ?? 0)] }],
  }
}

export function expensesByCategory({ repos, db, currency, from, to }: ReportInput): ReportBody {
  const names = new Map(repos.expenseCategories.list().map(row => [row.id, row.name])), bills = new Set(repos.payables.listPayments().map(row => row.id)), business = named(), personal = named()
  for (const row of listCashExpenses(db)) {
    if (row.currency !== currency || !inRange(row.date, { from, to })) continue
    const name = bills.has(row.id) ? 'Vendor Bills' : names.get(row.category_id ?? '') ?? 'No Category'
    business.add(name, row.business); personal.add(name, row.personal)
  }
  const rows = [...new Set([...business.rows(), ...personal.rows()].map(([name]) => name))].map(name => ({ name, business: business.get(name), personal: personal.get(name) })).sort((a, b) => b.business + b.personal - a.business - a.personal)
  const all = business.total() + personal.total()
  return {
    summary: [{ label: 'Business', value: business.total(), kind: 'money' }, { label: 'Personal', value: personal.total(), kind: 'money' }, { label: 'Net Spending', value: all, kind: 'money', strong: true }],
    tables: [{ title: 'Categories', columns: [text('Category'), money('Business'), money('Personal'), money('Total')], rows: rows.map(row => ({ cells: [row.name, row.business || null, row.personal || null, row.business + row.personal] })), total: ['Total', business.total(), personal.total(), all] }],
    notes: ['Counts what was paid, less refunds. A vendor bill counts when it is paid. Project costs are under Business.'],
  }
}

export function unbilledExpenses({ repos, currency }: ReportInput): ReportBody {
  const standings = expenseStandings(repos), projects = new Map(repos.projects.list().map(row => [row.id, row])), customers = new Map(repos.customers.list().map(row => [row.id, row.client_name])), byProject = named()
  const rows = repos.expenseItems.list().flatMap(row => { const now = standings.get(row.id)!; return now.status === 'Unbilled' && now.due > 0 && now.dueCurrency === currency ? [{ row, due: now.due, project: projects.get(row.project_id ?? '') }] : [] }).reverse()
  for (const row of rows) byProject.add(row.project?.name ?? 'Project', row.due)
  return {
    summary: [{ label: 'Expenses', value: rows.length, kind: 'number' }, { label: 'To Invoice', value: byProject.total(), kind: 'money', strong: true }],
    tables: [{ title: 'By Project', columns: [text('Project'), money('To Invoice')], rows: byProject.rows().map(cells => ({ cells })), total: ['Total', byProject.total()] },
      { title: 'Expenses', columns: [text('Expense'), date('Date'), text('Project'), text('Customer'), money('To Invoice')], rows: rows.map(({ row, due, project }) => ({ link: { path: '/expense-detail', id: row.id }, cells: [row.description, row.expense_date, project?.name ?? '', customers.get(project?.customer_id ?? '') ?? '', due] })), total: ['Total', '', '', '', byProject.total()] }],
  }
}

export function spendingByVendor(input: ReportInput): ReportBody {
  const { repos, currency } = input, paid = named(), vendors = new Map<string, { name: string; count: number; billed: number; paid: number }>()
  for (const row of repos.payables.listPayments()) paid.add(row.bill_id, row.amount)
  for (const row of repos.payables.list()) {
    if (row.currency !== currency || !inRange(row.bill_date, input)) continue
    const key = row.vendor.trim().toLowerCase(), item = vendors.get(key) ?? { name: row.vendor, count: 0, billed: 0, paid: 0 }
    item.count++; item.billed += row.amount; item.paid += paid.get(row.id); vendors.set(key, item)
  }
  const rows = [...vendors.values()].sort((a, b) => b.billed - a.billed), billed = sum(rows, row => row.billed), settled = sum(rows, row => row.paid)
  return {
    summary: [{ label: 'Vendors', value: rows.length, kind: 'number' }, { label: 'Paid', value: settled, kind: 'money' }, { label: 'Billed', value: billed, kind: 'money', strong: true }],
    tables: [{ title: 'Vendors', columns: [text('Vendor'), number('Bills'), money('Paid'), money('Balance'), money('Billed')], rows: rows.map(row => ({ cells: [row.name, row.count, row.paid, row.billed - row.paid, row.billed] })), total: ['Total', sum(rows, row => row.count), settled, billed - settled, billed] }],
    notes: ['Counts vendor bills. Other expenses have no vendor.'],
  }
}

export function salesByItem(input: ReportInput): ReportBody {
  const { repos, currency } = input, items = new Map<string, { name: string; unit: string; quantity: number; amount: number; invoices: Set<string> }>()
  let other = 0
  for (const invoice of repos.invoices.list()) {
    if (invoice.currency !== currency || !inRange(invoice.invoice_date, input)) continue
    const lines = invoiceItems(invoice)
    other += invoice.billed_amount - invoiceItemsTotal(lines)
    for (const line of lines) {
      const key = line.description.trim().toLowerCase() + '|' + line.unit, item = items.get(key) ?? { name: line.description, unit: line.unit, quantity: 0, amount: 0, invoices: new Set<string>() }
      item.quantity = tidy(item.quantity + line.quantity); item.amount += invoiceItemAmount(line); item.invoices.add(invoice.id); items.set(key, item)
    }
  }
  const rows = [...items.values()].sort((a, b) => b.amount - a.amount), total = sum(rows, row => row.amount) + other
  return {
    summary: [{ label: 'Items', value: rows.length, kind: 'number' }, { label: 'Sales', value: total, kind: 'money', strong: true }],
    tables: [{ title: 'Items', columns: [text('Item'), number('Invoices'), number('Quantity'), text('Unit'), money('Sales')], rows: [...rows.map(row => ({ cells: [row.name, row.invoices.size, row.quantity, row.unit, row.amount] })), ...(other ? [{ cells: ['Not Itemised', null, null, '', other] }] : [])], total: ['Total', '', '', '', total] }],
  }
}

export const salesOrders = (input: ReportInput) => orders(input, 'sale')
export const purchaseOrders = (input: ReportInput) => orders(input, 'purchase')
function orders(input: ReportInput, kind: 'sale' | 'purchase'): ReportBody {
  const { repos, currency } = input, sale = kind === 'sale', customers = new Map(repos.customers.list().map(row => [row.id, row.client_name])), billed = named()
  if (sale) for (const row of repos.invoices.list()) { if (row.sales_order_id) billed.add(row.sales_order_id, row.billed_amount) }
  else for (const row of repos.payables.list()) if (row.purchase_order_id) billed.add(row.purchase_order_id, row.amount)
  const rows = repos.orders.list().filter(row => row.kind === kind && row.currency === currency && inRange(row.order_date, input)).reverse().map(row => ({ row, total: invoiceItemsTotal(row.items), billed: billed.get(row.id) }))
  const live = rows.filter(row => row.row.status !== 'Cancelled'), open = live.filter(row => row.row.status !== 'Completed'), total = sum(live, row => row.total), done = sum(live, row => row.billed), label = sale ? 'Invoiced' : 'Billed'
  return {
    summary: [{ label: 'Orders', value: live.length, kind: 'number' }, { label: 'Open Orders', value: open.length, kind: 'number' }, { label, value: done, kind: 'money' }, { label: 'Ordered', value: total, kind: 'money', strong: true }],
    tables: [{ title: 'Orders', columns: [text('Order'), date('Date'), text(sale ? 'Customer' : 'Supplier'), text('Status'), money(label), money('Ordered')],
      rows: rows.map(({ row, total, billed }) => ({ link: { path: '/order', id: row.id }, cells: [row.code, row.order_date, (sale ? customers.get(row.customer_id ?? '') : row.supplier) ?? '', row.status, billed || null, total] })), total: ['Total', '', '', '', done, total] }],
    notes: rows.length !== live.length ? ['Cancelled orders are listed but not counted in the totals.'] : [],
  }
}

/** What a completed purchase order paid for each unit, on average. */
function averageCosts({ repos, currency, to }: ReportInput) {
  const bought = new Map<string, { quantity: number; amount: number }>()
  for (const order of repos.orders.list()) {
    if (order.kind !== 'purchase' || order.status !== 'Completed' || order.currency !== currency || !order.completed_on || order.completed_on > to) continue
    for (const line of order.items) if (line.catalog_id && line.stock_milli) {
      const item = bought.get(line.catalog_id) ?? { quantity: 0, amount: 0 }
      item.quantity += line.stock_milli / 1000; item.amount += invoiceItemAmount(line); bought.set(line.catalog_id, item)
    }
  }
  return (id: string) => { const item = bought.get(id); return item ? item.amount / item.quantity : null }
}
export function stockSummary(input: ReportInput): ReportBody {
  const { repos, currency, to } = input, cost = averageCosts(input)
  const rows = repos.catalog.list().filter(row => row.kind === 'goods' && row.currency === currency).map(row => {
    const stock = tidy(sum(repos.catalog.history(row.id).filter(entry => entry.day <= to), entry => entry.quantity)), each = cost(row.id)
    return { row, stock, each: each == null ? null : Math.round(each), value: each == null ? null : Math.round(each * stock), low: row.minimum_stock != null && stock < row.minimum_stock }
  }), value = sum(rows, row => row.value ?? 0), unknown = rows.some(row => row.value == null && row.stock)
  return {
    summary: [{ label: 'Items', value: rows.length, kind: 'number' }, { label: 'Low Stock', value: rows.filter(row => row.low).length, kind: 'number' }, { label: 'Stock Value', value, kind: 'money', strong: true }],
    tables: [{ title: 'Stock', columns: [text('Item'), text('Code'), number('On Hand'), text('Unit'), number('Minimum'), text('Level'), money('Average Cost'), money('Value')],
      rows: rows.map(({ row, stock, each, value, low }) => ({ link: { path: '/catalog-item', id: row.id }, cells: [row.name, row.code, stock, row.unit, row.minimum_stock ?? null, low ? 'Low' : stock ? 'In Stock' : 'None', each, value] })), total: ['Total', '', '', '', '', '', '', value] }],
    notes: ['Value uses the average cost on completed purchase orders.', ...(unknown ? ['Some stock has no purchase order, so it has no value here.'] : [])],
  }
}
export function stockMovement(input: ReportInput): ReportBody {
  const { repos, from, to } = input, goods = repos.catalog.list().filter(row => row.kind === 'goods').map(row => ({ row, entries: repos.catalog.history(row.id).reverse() }))
  const rows = goods.map(({ row, entries }) => {
    const during = entries.filter(entry => inRange(entry.day, { from, to })), opening = tidy(sum(entries.filter(entry => entry.day < from), entry => entry.quantity)), into = tidy(sum(during, entry => Math.max(0, entry.quantity))), out = tidy(sum(during, entry => Math.max(0, -entry.quantity)))
    return { row, during, opening, into, out, closing: tidy(opening + into - out) }
  }).filter(row => row.opening || row.during.length), entries = rows.flatMap(({ row, during }) => during.map(entry => ({ row, entry }))).sort((a, b) => a.entry.day.localeCompare(b.entry.day))
  return {
    summary: [{ label: 'Items', value: rows.length, kind: 'number' }, { label: 'Movements', value: entries.length, kind: 'number', strong: true }],
    tables: [{ title: 'By Item', columns: [text('Item'), text('Unit'), number('Opening'), number('In'), number('Out'), number('Closing')], rows: rows.map(({ row, opening, into, out, closing }) => ({ link: { path: '/catalog-item', id: row.id }, cells: [row.name, row.unit, opening, into, out, closing] })) },
      { title: 'Movements', columns: [text('Item'), date('Date'), text('Reason'), number('Quantity')], rows: entries.map(({ row, entry }) => ({ link: entry.order_id ? { path: '/order' as const, id: entry.order_id } : { path: '/catalog-item' as const, id: row.id }, cells: [row.name, entry.day, entry.label, entry.quantity] })) }],
  }
}

export function peopleBalances({ repos, currency, to }: ReportInput): ReportBody {
  const names = new Map(repos.people.list().map(row => [row.id, row.name])), balances = named()
  for (const row of repos.people.activity()) if (row.currency === currency && row.date <= to) balances.add(row.person_id, row.change)
  const rows = balances.rows().sort((a, b) => b[1] - a[1]), owed = sum(rows, row => Math.max(0, row[1])), owing = sum(rows, row => Math.max(0, -row[1]))
  return {
    summary: [{ label: 'Owed to You', value: owed, kind: 'money' }, { label: 'You Owe', value: owing, kind: 'money' }, { label: owed < owing ? 'Net You Owe' : 'Net Owed to You', value: Math.abs(owed - owing), kind: 'money', strong: true }],
    tables: [{ title: 'People', columns: [text('Person'), money('Owes You'), money('You Owe')], rows: rows.map(([id, amount]) => ({ link: { path: '/person-detail', id }, cells: [names.get(id) ?? 'Person', amount > 0 ? amount : null, amount < 0 ? -amount : null] })), total: ['Total', owed, owing] }],
  }
}
