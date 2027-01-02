import { listCashExpenses } from '../data/repositories/cashExpenses'
import { gstin, gstState, gstinState, roundDecimal, type GstSplit } from '../domain'
import { date, money, percent, text } from './columns'
import { businessState, inRange, invoiceTax, named, purchaseGst, sum } from './shared'
import type { ReportBody, ReportInput, Row } from './types'

const NO_STATE = 'Add your GSTIN as the Tax ID in Business Details, and a place of supply on each invoice, to split GST into CGST, SGST and IGST.'

function sales(input: ReportInput) {
  const { repos, currency } = input, state = businessState(repos), customers = new Map(repos.customers.list().map(row => [row.id, row]))
  const all = repos.invoices.list().filter(row => inRange(row.invoice_date, input)).reverse(), own = all.filter(row => row.currency === currency)
  const rows = own.map(row => ({ row, customer: customers.get(row.customer_id), tax: invoiceTax(row, state) }))
  return { state, entered: rows.filter((item): item is typeof item & { tax: GstSplit } => !!item.tax), missing: rows.filter(item => !item.tax), foreign: all.length - own.length }
}
/** Null when any part is unknown, so a total is never short without saying so. */
const part = (rows: readonly { tax: GstSplit }[], key: 'cgst' | 'sgst' | 'igst') => rows.some(row => row.tax[key] == null) ? null : sum(rows, row => row.tax[key]!)
const foreignNote = (count: number) => count ? [`${count} ${count === 1 ? 'invoice is' : 'invoices are'} in other currencies and not included. Your CA needs ${count === 1 ? 'its' : 'their'} rupee value for exports.`] : []

export function gstSales(input: ReportInput): ReportBody {
  const { entered, missing, foreign } = sales(input), split = entered.some(row => row.tax.igst == null)
  // Until every invoice can be split, the GST itself stands in its own column.
  const whole = <T,>(value: T) => split ? [value] : []
  const totals = [sum(entered, row => row.tax.taxable), ...whole(sum(entered, row => row.tax.gst)), part(entered, 'cgst'), part(entered, 'sgst'), part(entered, 'igst'), sum(entered, row => row.row.billed_amount)], gst = sum(entered, row => row.tax.gst)
  const groups = (of: (item: typeof entered[number]) => string) => { const map = new Map<string, typeof entered>(); for (const item of entered) map.set(of(item), [...map.get(of(item)) ?? [], item]); return [...map].sort(([a], [b]) => a.localeCompare(b)) }
  const grouped = (title: string, label: string, of: (item: typeof entered[number]) => string) => ({ title, columns: [text(label), money('Taxable Value'), ...whole(money('GST')), money('CGST'), money('SGST'), money('IGST'), money('Total')],
    rows: groups(of).map(([name, rows]) => ({ cells: [name, sum(rows, row => row.tax.taxable), ...whole(sum(rows, row => row.tax.gst)), part(rows, 'cgst'), part(rows, 'sgst'), part(rows, 'igst'), sum(rows, row => row.row.billed_amount)] })), total: ['Total', ...totals] })
  return {
    summary: [{ label: 'Taxable Value', value: totals[0]!, kind: 'money' }, { label: 'GST', value: gst, kind: 'money', strong: true }, ...(missing.length ? [{ label: 'GST Not Entered', value: `${missing.length} ${missing.length === 1 ? 'Invoice' : 'Invoices'}`, kind: 'text' as const }] : [])],
    tables: [{ title: 'Invoices', columns: [text('Invoice'), date('Date'), text('Customer'), text('GSTIN'), text('Place of Supply'), text('HSN/SAC'), percent('Rate'), money('Taxable Value'), ...whole(money('GST')), money('CGST'), money('SGST'), money('IGST'), money('Total')],
      rows: entered.map(({ row, customer, tax }) => ({ link: { path: '/invoice-detail', id: row.id }, cells: [row.code, row.invoice_date, customer?.billing_name || customer?.client_name || 'Customer', gstin(customer?.tax_id), gstState(row.place_of_supply), row.hsn_sac, row.gst_rate! / 100, tax.taxable, ...whole(tax.gst), tax.cgst, tax.sgst, tax.igst, row.billed_amount] })), total: ['Total', '', '', '', '', '', '', ...totals] },
      grouped('By Customer Type', 'Type', item => gstin(item.customer?.tax_id) ? 'Registered, B2B' : 'Unregistered, B2C'), grouped('By HSN/SAC and Rate', 'HSN/SAC', item => `${item.row.hsn_sac ?? 'No Code'}, ${item.row.gst_rate}%`),
      ...(missing.length ? [{ title: 'GST Not Entered', columns: [text('Invoice'), date('Date'), text('Customer'), money('Total')], rows: missing.map(({ row, customer }): Row => ({ link: { path: '/invoice-detail', id: row.id }, cells: [row.code, row.invoice_date, customer?.client_name ?? 'Customer', row.billed_amount] })), total: ['Total', '', '', sum(missing, item => item.row.billed_amount)] }] : [])],
    notes: [...(split ? [NO_STATE] : []), ...(missing.length ? ['Invoices under GST Not Entered are not in the totals. Add their GST, or 0% when none is charged.'] : []), ...foreignNote(foreign)],
  }
}

type Heads = { cgst: number; sgst: number; igst: number }
/** Uses input GST in the order the law sets: IGST credit first, on IGST and then the other two. CGST and SGST credit never pay each other. */
export function netGst(output: Heads, input: Heads) {
  const spare = Math.max(0, input.igst - output.igst)
  const toCgst = Math.min(spare, Math.max(0, output.cgst - input.cgst)), toSgst = Math.min(spare - toCgst, Math.max(0, output.sgst - input.sgst))
  const igstLeft = Math.max(0, output.igst - input.igst), cgstSpare = Math.max(0, input.cgst - output.cgst), fromCgst = Math.min(igstLeft, cgstSpare)
  const fromSgst = Math.min(igstLeft - fromCgst, Math.max(0, input.sgst - output.sgst))
  const payable = { igst: igstLeft - fromCgst - fromSgst, cgst: Math.max(0, output.cgst - input.cgst - toCgst), sgst: Math.max(0, output.sgst - input.sgst - toSgst) }
  const all = (heads: Heads) => heads.cgst + heads.sgst + heads.igst
  return { payable, total: all(payable), carried: all(input) - all(output) + all(payable) }
}

export function gstSummary(input: ReportInput): ReportBody {
  const { state, entered, missing, foreign } = sales(input), bought = purchaseGst(input), rates = new Map<number, typeof entered>()
  for (const item of entered) rates.set(item.row.gst_rate!, [...rates.get(item.row.gst_rate!) ?? [], item])
  const output = { cgst: part(entered, 'cgst'), sgst: part(entered, 'sgst'), igst: part(entered, 'igst') }, outTotal = sum(entered, row => row.tax.gst), inTotal = sum(bought, row => row.gst)
  const known = !!state && bought.every(row => row.gstin), heads = { cgst: 0, sgst: 0, igst: 0 }
  for (const row of bought) if (gstinState(row.gstin) === state) { heads.cgst += Math.floor(row.gst / 2); heads.sgst += row.gst - Math.floor(row.gst / 2) } else heads.igst += row.gst
  const net = known && output.cgst != null && output.sgst != null && output.igst != null ? netGst(output as Heads, heads) : null
  const inputCells = known ? [heads.cgst, heads.sgst, heads.igst] : bought.length ? [null, null, null] : [0, 0, 0]
  return {
    summary: [{ label: 'GST on Sales', value: outTotal, kind: 'money' }, { label: 'GST Paid on Purchases', value: inTotal, kind: 'money' },
      ...(net?.carried ? [{ label: 'Credit Carried Forward', value: net.carried, kind: 'money' as const }] : []), { label: 'Net GST Payable', value: net ? net.total : Math.max(0, outTotal - inTotal), kind: 'money', strong: true }],
    tables: [{ title: 'Summary', columns: [text('GST'), money('CGST'), money('SGST'), money('IGST'), money('Total')], rows: [{ cells: ['On Sales', output.cgst, output.sgst, output.igst, outTotal] }, { cells: ['Paid on Purchases', ...inputCells, inTotal] }, ...(net ? [{ cells: ['Payable', net.payable.cgst, net.payable.sgst, net.payable.igst, net.total] }] : [])] },
      { title: 'Sales by Rate', columns: [text('Rate'), money('Taxable Value'), money('GST')], rows: [...rates].sort(([a], [b]) => a - b).map(([rate, rows]) => ({ cells: [`${rate}%`, sum(rows, row => row.tax.taxable), sum(rows, row => row.tax.gst)] })), total: ['Total', sum(entered, row => row.tax.taxable), outTotal] },
      { title: 'Purchases with GST', columns: [text('Purchase'), date('Date'), text('Vendor GSTIN'), money('Amount'), money('GST')], rows: bought.map(row => ({ link: row.link, cells: [row.name, row.day, row.gstin, row.amount, row.gst] })), total: ['Total', '', '', sum(bought, row => row.amount), inTotal] }],
    notes: [...(net ? [] : [NO_STATE, ...(bought.some(row => !row.gstin) ? ['Some purchases have no vendor GSTIN. Credit usually needs one.'] : [])]), 'Your CA confirms which purchase GST can be claimed.',
      ...(missing.length ? [`${missing.length} ${missing.length === 1 ? 'invoice has' : 'invoices have'} GST Not Entered and ${missing.length === 1 ? 'is' : 'are'} not in these totals.`] : []), ...foreignNote(foreign)],
  }
}

export function tdsReport(input: ReportInput): ReportBody {
  const { repos, currency } = input, invoices = new Map(repos.invoices.list().map(row => [row.id, row])), customers = new Map(repos.customers.list().map(row => [row.id, row]))
  const rows = repos.payments.list().filter(row => row.status === 'Received' && row.currency === currency && !!row.tds_amount && !!row.date_received && inRange(row.date_received, input)).sort((a, b) => a.date_received!.localeCompare(b.date_received!) || a.code.localeCompare(b.code))
    .map(row => { const invoice = invoices.get(row.invoice_id); return { row, invoice, customer: customers.get(invoice?.customer_id ?? '') } }), names = new Map<string, { name: string; tax: string | null; paid: number; tds: number }>()
  for (const { row, customer } of rows) { const key = customer?.id ?? '', item = names.get(key) ?? { name: customer?.billing_name || customer?.client_name || 'Customer', tax: customer?.tax_id ?? null, paid: 0, tds: 0 }; item.paid += row.amount; item.tds += row.tds_amount!; names.set(key, item) }
  const paid = sum(rows, item => item.row.amount), tds = sum(rows, item => item.row.tds_amount!)
  return {
    summary: [{ label: 'Received', value: paid, kind: 'money' }, { label: 'TDS Deducted', value: tds, kind: 'money', strong: true }],
    tables: [{ title: 'By Customer', columns: [text('Customer'), text('Tax ID'), money('Received'), money('Before TDS'), money('TDS')], rows: [...names.values()].filter(row => row.tds).map(row => ({ cells: [row.name, row.tax, row.paid, row.paid + row.tds, row.tds] })), total: ['Total', '', paid, paid + tds, tds] },
      { title: 'Payments', columns: [text('Payment'), date('Date'), text('Customer'), text('Invoice'), money('Received'), money('TDS')], rows: rows.map(({ row, invoice, customer }) => ({ link: invoice && { path: '/invoice-detail', id: invoice.id }, cells: [row.code, row.date_received, customer?.client_name ?? 'Customer', invoice?.code ?? '', row.amount, row.tds_amount!] })), total: ['Total', '', '', '', paid, tds] }],
    notes: ['Match these amounts with the TDS shown on the income tax portal.'],
  }
}

/** Counts money when it moves. Profit and Loss counts it when it is billed. */
export function incomeTaxSummary(input: ReportInput): ReportBody {
  const { repos, db, currency } = input, state = businessState(repos), invoices = new Map(repos.invoices.list().map(row => [row.id, row])), bills = new Map(repos.payables.list().map(row => [row.id, row])), billPaid = new Map(repos.payables.listPayments().map(row => [row.id, row]))
  const payments = repos.payments.list().filter(row => row.status === 'Received' && row.currency === currency && !!row.date_received && inRange(row.date_received, input))
  const received = sum(payments, row => row.amount), tds = sum(payments, row => row.tds_amount ?? 0)
  const gst = sum(payments, row => { const invoice = invoices.get(row.invoice_id), tax = invoice && invoiceTax(invoice, state); return tax ? roundDecimal(tax.gst * (row.settled_invoice_ccy ?? 0) / invoice.billed_amount) : 0 })
  const gstInRupees = currency === 'INR' ? gst : 0
  const names = new Map(repos.expenseCategories.list().map(row => [row.id, row.name])), costs = named(), moneyIn = new Set(repos.moneyIn.list().map(row => row.id))
  let other = 0
  for (const row of listCashExpenses(db)) {
    if (row.currency !== currency || !inRange(row.date, input)) continue
    if (moneyIn.has(row.id)) other += row.income ?? 0
    costs.add(billPaid.has(row.id) ? 'Vendor Bills' : names.get(row.category_id ?? '') ?? 'No Category', row.business)
  }
  // A bill's GST leaves with its payments, so it is taken out in the same shares.
  const claimed = sum(purchaseGst(input).filter(row => row.link.path === '/expense-detail'), row => row.gst) + sum([...billPaid.values()], row => {
    const bill = bills.get(row.bill_id)
    return bill && bill.kind === 'business' && bill.currency === currency && bill.gst_amount && inRange(row.payment_date, input) ? roundDecimal(bill.gst_amount * row.amount / bill.amount) : 0
  })
  if (claimed) costs.add('Less GST Paid on Purchases', -claimed)
  const income = received + tds + other - gstInRupees, rows = ([['Payments Received', received], ['TDS Deducted by Customers', tds], ['Other Income', other], ['Less GST Collected', -gstInRupees]] as [string, number][]).filter(row => row[1])
  return {
    summary: [{ label: 'Receipts', value: income, kind: 'money' }, { label: 'Business Expenses', value: costs.total(), kind: 'money' }, { label: 'Net Income', value: income - costs.total(), kind: 'money', strong: true }, ...(tds ? [{ label: 'TDS Already Deducted', value: tds, kind: 'money' as const }] : [])],
    tables: [{ title: 'Receipts', columns: [text('Item'), money('Amount')], rows: rows.map(cells => ({ cells })), total: ['Total', income] }, { title: 'Business Expenses', columns: [text('Category'), money('Amount')], rows: costs.rows().sort((a, b) => b[1] - a[1]).map(cells => ({ cells })), total: ['Total', costs.total()] }],
    notes: ['Counts money when it was received or paid. Personal spending is left out. Your CA works out deductions and the tax itself.'],
  }
}
