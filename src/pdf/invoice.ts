import type { BankAccountRow, ExpenseItemRow, CustomerRow, InvoiceRow, PaymentRow, ProjectRow, ServiceRow } from '../data/types'
import { calculateInvoice, formatMoney } from '../domain'

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
const line = (...values: (string | null | undefined)[]) => values.filter(Boolean).map(value => esc(value).replace(/\r\n|\r|\n/g, '<br>')).join('<br>')
const field = (label: string, value?: string | null) => value ? `<div><strong>${esc(label)}:</strong> ${esc(value)}</div>` : ''
const safeFile = (value: string) => value.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '')

export function invoicePdf(input: {
  invoice: InvoiceRow; customer: CustomerRow; bank: BankAccountRow | null; payments: readonly PaymentRow[]
  project?: ProjectRow | null; services: readonly ServiceRow[]; reimbursements?: readonly ExpenseItemRow[]; profile: Record<string, string | null>
}) {
  const { invoice, customer, bank, payments, project, services, profile } = input
  const calc = calculateInvoice(invoice, payments)
  const paid = calc.status === 'PAID'
  const title = paid ? 'Payment receipt' : 'Invoice'
  const receipts = payments.filter(payment => payment.status === 'Received' && payment.voided_at == null && payment.reverses_payment_id == null)
  const received = receipts.reduce((sum, p) => p.currency === calc.paid_currency ? sum + p.amount : sum, 0)
  const description = [project && `Freelance services – ${project.name}`, ...services.map(service => `${service.description} (${service.service_month})`)].filter(Boolean).join(' + ')
  const status = paid ? 'Paid' : calc.status === 'PARTIALLY PAID' ? 'Partially paid' : 'Unpaid'
  const bankBlock = bank ? line(bank.holder, bank.bank_name) + field('Account number', bank.account_number) +
    field('IFSC / SWIFT', bank.ifsc_swift) + field('IBAN', bank.iban) + (!paid && invoice.currency === 'INR' ? field('UPI ID', bank.upi_id) : '') : 'Not available'
  const emailPhone = [profile.billing_email, profile.phone].filter(Boolean).join(' | ')
  const tax = profile.tax_id ? `${profile.tax_id_label || 'Tax ID'}: ${profile.tax_id}` : null
  const customerTax = customer.tax_id ? `Tax ID: ${customer.tax_id}` : null
  const money = (value: number, currency = invoice.currency) => esc(currency === 'AED' || currency === 'SAR' ? `${currency} ${(value / 100).toFixed(2)}` : formatMoney(value, currency))
  return {
    fileName: `${safeFile(invoice.code)}_${safeFile(customer.client_name) || 'Customer'}.pdf`,
    html: `<!doctype html><html><head><meta charset="UTF-8"><style>
      @page { size:A4; margin:20mm; } * { box-sizing:border-box; } body {font-family:Arial,sans-serif;color:#172033;font-size:13px;line-height:1.5;}
      h1 {color:#173e75;font-size:34px;margin:0} h2 {font-size:13px;color:#173e75;text-transform:uppercase;margin:0 0 8px}
      header {border-bottom:3px solid #173e75;padding-bottom:14px;margin-bottom:28px} .meta{color:#46556a}
      table{border-collapse:collapse;width:100%} .parties td{vertical-align:top;width:50%;padding:0 20px 22px 0}
      .items th{background:#173e75;color:white;padding:10px;text-align:left} .items td{padding:16px 10px;border-bottom:1px solid #cbd5e1}
      .right{text-align:right!important} .totals{width:55%;margin:20px 0 25px auto}.totals td{padding:7px 0;border-bottom:1px solid #dce3ed}
      .bank{border:1px solid #cbd5e1;padding:16px;margin-top:20px} footer{margin-top:30px;border-top:1px solid #cbd5e1;padding-top:12px;color:#46556a;font-size:11px}
      </style></head><body><header><h1>${title}</h1><div class="meta">${esc(invoice.code)} &nbsp; | &nbsp; ${esc(invoice.invoice_date)} &nbsp; | &nbsp; ${esc(invoice.currency)}</div></header>
      <table class="parties"><tr><td><h2>From</h2>${line(profile.name, profile.professional_title || 'Independent Freelancer', profile.billing_address, emailPhone, tax, profile.website)}</td>
      <td><h2>Bill to</h2>${line(customer.billing_name || customer.client_name, customer.billing_address,
        [customer.billing_email, customer.mobile].filter(Boolean).join(' | '), customerTax, customer.website)}</td></tr></table>
      <table class="items"><thead><tr><th>Description</th>${invoice.invoice_pct != null ? '<th>Milestone</th>' : ''}<th class="right">Amount</th></tr></thead><tbody><tr>
      <td>${esc(description || 'Freelance services')}</td>${invoice.invoice_pct != null ? `<td>${esc((invoice.invoice_pct * 100).toFixed(2).replace(/\.?0+$/, ''))}%</td>` : ''}
      <td class="right">${money(invoice.billed_amount - (invoice.reimbursement_amount ?? 0))}</td></tr>
      ${(input.reimbursements ?? []).map(item => `<tr><td>${esc(item.description)} (reimbursable)</td>${invoice.invoice_pct != null ? '<td></td>' : ''}<td class="right">${money(item.project_amount ?? 0)}</td></tr>`).join('')}</tbody></table>
      <table class="totals"><tr><td>Invoice total</td><td class="right">${money(invoice.billed_amount)}</td></tr>
      ${invoice.alt_currency && invoice.alt_amount != null && !paid ? `<tr><td>Alternatively payable in</td><td class="right">${money(invoice.alt_amount, invoice.alt_currency)}</td></tr>` : ''}
      ${calc.paid_bonus ? `<tr><td>Bonus received</td><td class="right">${money(calc.paid_bonus)}</td></tr>` : ''}
      ${received > 0 ? `<tr><td>Amount received</td><td class="right">${money(received, calc.paid_currency)}</td></tr>` : ''}
      <tr><td><strong>Balance due</strong></td><td class="right"><strong>${money(paid ? 0 : calc.receivable, calc.paid_currency)}</strong></td></tr>
      <tr><td>Status</td><td class="right"><strong>${status}</strong></td></tr></table>
      <div class="bank"><h2>${paid ? 'Paid to' : 'Pay to'}</h2>${bankBlock}</div>
      <footer>Invoice enquiries: ${esc(emailPhone)}</footer></body></html>`,
  }
}
