import type { BankAccountRow, ExpenseItemRow, CustomerRow, InvoiceRow, PaymentRow, ProjectRow, ServiceRow } from '../data/types'
import { calculateInvoice, formatMoney, type Currency } from '../domain'

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
const line = (...values: (string | null | undefined)[]) => values.filter(Boolean).map(value => esc(value).replace(/\r\n|\r|\n/g, '<br>')).join('<br>')
const field = (label: string, value?: string | null) => value ? `<div><strong>${esc(label)}:</strong> ${esc(value)}</div>` : ''
const safeFile = (value: string) => value.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '')

export interface InvoiceContent {
  invoice: InvoiceRow; customer: CustomerRow; accounts: readonly BankAccountRow[]; payments: readonly PaymentRow[]
  project?: ProjectRow | null; services: readonly ServiceRow[]; reimbursements?: readonly ExpenseItemRow[]; profile: Record<string, string | null>
}
type Money = { value: number; currency: Currency }

/** Everything an invoice says, once. The PDF and the preview in the app both print this. */
export function invoiceDocument(input: InvoiceContent) {
  const { invoice, customer, accounts, payments, project, services, profile } = input
  const calc = calculateInvoice(invoice, payments)
  const paid = calc.status === 'PAID'
  const account = new Map(accounts.map(item => [item.id, item]))
  const receipts = payments
    .filter(payment => payment.status === 'Received' && payment.voided_at == null && payment.reverses_payment_id == null)
    .sort((a, b) => (a.date_received ?? '').localeCompare(b.date_received ?? '') || a.code.localeCompare(b.code))
  const received = new Map<Currency, number>()
  for (const payment of receipts) received.set(payment.currency, (received.get(payment.currency) ?? 0) + payment.amount)
  const amount = (value: number, currency: Currency = invoice.currency): Money => ({ value, currency })
  const milestone = invoice.invoice_pct == null ? null : (invoice.invoice_pct * 100).toFixed(2).replace(/\.?0+$/, '') + '%'
  const work = [project && `Professional services – ${project.name}`, ...services.map(service => `${service.description} (${service.service_month})`)]
  const text = (...values: (string | null | undefined)[]) => values.filter((value): value is string => !!value)
  const contact = (...values: (string | null | undefined)[]) => text(...values).join(' | ')
  const totals: { label: string; amount: Money }[] = [{ label: 'Invoice Total', amount: amount(invoice.billed_amount) }]
  if (invoice.alt_currency && invoice.alt_amount != null && !paid) totals.push({ label: 'Alternatively Payable In', amount: amount(invoice.alt_amount, invoice.alt_currency) })
  if (calc.paid_bonus) totals.push({ label: 'Bonus Received', amount: amount(calc.paid_bonus) })
  for (const [currency, value] of received) totals.push({ label: 'Amount Received', amount: amount(value, currency) })

  // Paid in one go, it names the account the money reached. Otherwise the payments list says so.
  const bank = account.get(paid && receipts.length === 1 ? receipts[0]!.bank_account_id : invoice.pay_to_bank_id)
  const details: [string, string | null][] = !bank || bank.kind === 'cash' ? [] : [
    ['Account Number', bank.account_number], ['IFSC / SWIFT', bank.ifsc_swift], ['IBAN', bank.iban],
    ['UPI ID', !paid && invoice.currency === 'INR' ? bank.upi_id : null],
  ]
  return {
    title: calc.pdf_title, code: invoice.code, date: invoice.invoice_date, currency: invoice.currency,
    paid, status: paid ? 'Paid' : calc.status === 'PARTIALLY PAID' ? 'Partially Paid' : 'Unpaid',
    from: text(profile.name, profile.professional_title || 'Independent Professional', profile.billing_address,
      contact(profile.billing_email, profile.phone), profile.tax_id ? `${profile.tax_id_label || 'Tax ID'}: ${profile.tax_id}` : null, profile.website),
    billTo: text(customer.billing_name || customer.client_name, customer.billing_address,
      contact(customer.billing_email, customer.mobile), customer.tax_id ? `Tax ID: ${customer.tax_id}` : null, customer.website),
    milestone,
    items: [
      { description: text(...work.map(item => item || null)).join(' + ') || 'Professional services', milestone, amount: amount(invoice.billed_amount - (invoice.reimbursement_amount ?? 0)) },
      ...(input.reimbursements ?? []).map(item => ({ description: `${item.description} (reimbursable)`, milestone: null, amount: amount(item.project_amount ?? 0) })),
    ],
    totals,
    balance: amount(paid ? 0 : calc.receivable, calc.paid_currency),
    payments: receipts.length > 1 || (receipts.length === 1 && !paid) ? receipts.map(payment => {
      const into = account.get(payment.bank_account_id)
      return { date: payment.date_received ?? '', method: into?.kind === 'cash' ? 'Cash' : into?.bank_name ?? 'Bank', amount: amount(payment.amount, payment.currency) }
    }) : [],
    payTo: paid && receipts.length > 1 ? null : {
      title: paid ? 'Paid To' : 'Pay To',
      lines: !bank ? ['Not available'] : bank.kind === 'cash' ? text('Cash', profile.name) : [bank.holder, bank.bank_name],
      details: details.filter((detail): detail is [string, string] => !!detail[1]),
    },
    enquiries: contact(profile.billing_email, profile.phone),
  }
}

export function invoicePdf(input: InvoiceContent) {
  const doc = invoiceDocument(input)
  const money = ({ value, currency }: Money) => esc(currency === 'AED' || currency === 'SAR' ? `${currency} ${(value / 100).toFixed(2)}` : formatMoney(value, currency))
  return {
    fileName: `${safeFile(doc.code)}_${safeFile(input.customer.client_name) || 'Customer'}.pdf`,
    html: `<!doctype html><html><head><meta charset="UTF-8"><style>
      @page { size:A4; margin:20mm; } * { box-sizing:border-box; } body {font-family:Arial,sans-serif;color:#243837;font-size:13px;line-height:1.5;}
      h1 {color:#243837;font-size:34px;margin:0} h2 {font-size:13px;color:#243837;text-transform:uppercase;margin:0 0 8px}
      header {border-bottom:3px solid #243837;padding-bottom:14px;margin-bottom:28px} .meta{color:#526462}
      table{border-collapse:collapse;width:100%} .parties td{vertical-align:top;width:50%;padding:0 20px 22px 0}
      .items th{background:#243837;color:white;padding:10px;text-align:left} .items td{padding:16px 10px;border-bottom:1px solid #D1D1D1}
      .right{text-align:right!important} .totals{width:55%;margin:20px 0 25px auto}.totals td{padding:7px 0;border-bottom:1px solid #E2E2E2}
      .payments{margin-top:20px}.payments th{text-align:left;padding:7px 0;border-bottom:1px solid #243837}.payments td{padding:7px 0;border-bottom:1px solid #E2E2E2}
      .bank{border:1px solid #D1D1D1;padding:16px;margin-top:20px} footer{margin-top:30px;border-top:1px solid #D1D1D1;padding-top:12px;color:#526462;font-size:11px}
      </style></head><body><header><h1>${doc.title}</h1><div class="meta">${esc(doc.code)} &nbsp; | &nbsp; ${esc(doc.date)} &nbsp; | &nbsp; ${esc(doc.currency)}</div></header>
      <table class="parties"><tr><td><h2>From</h2>${line(...doc.from)}</td><td><h2>Bill To</h2>${line(...doc.billTo)}</td></tr></table>
      <table class="items"><thead><tr><th>Description</th>${doc.milestone ? '<th>Milestone</th>' : ''}<th class="right">Amount</th></tr></thead><tbody>
      ${doc.items.map(item => `<tr><td>${esc(item.description)}</td>${doc.milestone ? `<td>${esc(item.milestone)}</td>` : ''}<td class="right">${money(item.amount)}</td></tr>`).join('')}</tbody></table>
      <table class="totals">${doc.totals.map(row => `<tr><td>${row.label}</td><td class="right">${money(row.amount)}</td></tr>`).join('')}
      <tr><td><strong>Balance Due</strong></td><td class="right"><strong>${money(doc.balance)}</strong></td></tr>
      <tr><td>Status</td><td class="right"><strong>${doc.status}</strong></td></tr></table>
      ${doc.payments.length ? `<div class="payments"><h2>Payments Received</h2><table><thead><tr><th>Date</th><th>Method</th><th class="right">Amount</th></tr></thead><tbody>${doc.payments.map(payment => `<tr><td>${esc(payment.date)}</td><td>${esc(payment.method)}</td><td class="right">${money(payment.amount)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${doc.payTo ? `<div class="bank"><h2>${doc.payTo.title}</h2>${line(...doc.payTo.lines)}${doc.payTo.details.map(([label, value]) => field(label, value)).join('')}</div>` : ''}
      ${doc.enquiries ? `<footer>Invoice Enquiries: ${esc(doc.enquiries)}</footer>` : ''}</body></html>`,
  }
}
