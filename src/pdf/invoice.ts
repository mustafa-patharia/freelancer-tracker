import type { BankAccountRow, ExpenseItemRow, CustomerRow, InvoiceRow, PaymentRow, ProjectRow, ServiceRow } from '../data/types'
import { billingStages, PROJECT_FEE, calculateInvoice, calculatePaidBonus, gstinState, gstState, invoiceGst, invoiceItemAmount, invoiceItems, invoiceItemsTotal, invoiceStages, lineDiscountLabel, taxWithin, type Currency, type Quotation } from '../domain'
import { showDate } from '../domain/dates'
import { businessLines, contact, esc, field, line, logoImage, money, page, safeFile, text, type Money } from './page'

export interface InvoiceContent {
  invoice: InvoiceRow; customer: CustomerRow; accounts: readonly BankAccountRow[]; payments: readonly PaymentRow[]
  project?: ProjectRow | null; services: readonly ServiceRow[]; reimbursements?: readonly ExpenseItemRow[]; profile: Record<string, string | null>
  /** The project's quotations, to name the payment stages billed. */
  quotations?: readonly Quotation[]
  orderCode?: string
}

export type DocumentItem = { description: string; milestone: string | null; quantity?: string; rate?: Money; discount?: string | null; amount: Money }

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
  const bonuses = new Map<Currency, number>()
  for (const payment of receipts) {
    received.set(payment.currency, (received.get(payment.currency) ?? 0) + payment.amount)
    if (payment.bonus_amount) bonuses.set(payment.currency, (bonuses.get(payment.currency) ?? 0) + payment.bonus_amount)
  }
  const amount = (value: number, currency: Currency = invoice.currency): Money => ({ value, currency })
  const milestone = invoice.invoice_pct == null ? null : (invoice.invoice_pct * 100).toFixed(2).replace(/\.?0+$/, '') + '%'
  const work = [project?.name, ...services.map(service => `${service.description} (${service.service_month})`)]
  const lines = invoiceItems(invoice)
  const keys = invoiceStages(invoice), billedStages = billingStages(input.quotations ?? [], []).filter(stage => keys.includes(stage.key))
  const lineStages = new Set(lines.flatMap(item => item.stage_keys ?? []))
  const stages = billedStages.filter(stage => !lineStages.has(stage.key))
  const fee = invoice.billed_amount - (invoice.reimbursement_amount ?? 0) - invoiceItemsTotal(lines)
  const staged = stages.reduce((sum, stage) => sum + stage.amount, 0)
  // Tax was quoted inside the price, so the invoice says how much of it is tax.
  const taxes = new Map<string, number>()
  const gst = invoiceGst(invoice, gstinState(profile.tax_id))
  if (gst?.gst) {
    taxes.set('Taxable Value', gst.taxable)
    if (gst.igst) taxes.set(`IGST ${invoice.gst_rate}%`, gst.igst)
    else if (gst.cgst) for (const name of ['CGST', 'SGST']) taxes.set(`${name} ${invoice.gst_rate! / 2}%`, gst.cgst)
    else taxes.set(`Includes GST ${invoice.gst_rate}%`, gst.gst)
  } else if (invoice.gst_rate == null) {
    const quotedTax = (quotation: Quotation | undefined, part: number) => {
      if (!quotation?.tax_pct) return
      const label = `Includes ${quotation.tax_label ?? 'Tax'} ${quotation.tax_pct}%`
      taxes.set(label, (taxes.get(label) ?? 0) + taxWithin(part, quotation.tax_pct))
    }
    const parts = lines.filter(item => item.part_id), inParts = new Set(parts.flatMap(item => item.stage_keys ?? []))
    for (const { key, quotation, amount: part } of billedStages) if (!inParts.has(key)) quotedTax(quotation, part)
    for (const item of parts) quotedTax((input.quotations ?? []).find(quotation => item.part_id === PROJECT_FEE
      ? quotation.project_id === item.project_id && quotation.kind === 'original' && quotation.status === 'Approved' : quotation.id === item.part_id), invoiceItemAmount(item))
  }
  const totals: { label: string; amount: Money }[] = [{ label: 'Invoice Total', amount: amount(invoice.billed_amount) }, ...[...taxes].map(([label, value]) => ({ label, amount: amount(value) }))]
  if (invoice.alt_currency && invoice.alt_amount != null && !paid) totals.push({ label: 'Alternatively Payable In', amount: amount(invoice.alt_amount, invoice.alt_currency) })
  const legacyBonus = calculatePaidBonus(invoice, calc.applied)
  if (legacyBonus) bonuses.set(invoice.currency, (bonuses.get(invoice.currency) ?? 0) + legacyBonus)
  for (const [currency, value] of bonuses) totals.push({ label: 'Extra Payment Received', amount: amount(value, currency) })
  const tds = receipts.reduce((sum, payment) => sum + (payment.tds_amount ?? 0), 0)
  if (tds) totals.push({ label: 'TDS Deducted', amount: amount(tds, 'INR') })
  for (const [currency, value] of received) totals.push({ label: 'Amount Received', amount: amount(value, currency) })

  // Paid in one go, it names the account the money reached. Otherwise the payments list says so.
  const bank = account.get(paid && receipts.length === 1 ? receipts[0]!.bank_account_id : invoice.pay_to_bank_id)
  const details: [string, string | null][] = !bank || bank.kind === 'cash' ? [] : [
    ['Account Number', bank.account_number], ['IFSC / SWIFT', bank.ifsc_swift], ['IBAN', bank.iban],
    ['UPI ID', !paid && invoice.currency === 'INR' ? bank.upi_id : null],
  ]
  return {
    logo: profile.business_logo ?? null, customerLogo: customer.logo_uri, title: calc.pdf_title, code: invoice.code, date: showDate(invoice.invoice_date), currency: invoice.currency, orderCode: input.orderCode,
    paid, status: paid ? 'Paid' : calc.status === 'PARTIALLY PAID' ? 'Partially Paid' : 'Unpaid',
    facts: [['Due Date', invoice.due_date && showDate(invoice.due_date)], ['Place of Supply', gstState(invoice.place_of_supply)], ['HSN/SAC', invoice.hsn_sac]].filter((fact): fact is [string, string] => !!fact[1]),
    from: businessLines(profile),
    billTo: text(customer.billing_name || customer.client_name, customer.billing_address,
      contact(customer.billing_email, customer.mobile), customer.tax_id ? `Tax ID: ${customer.tax_id}` : null, customer.website),
    milestone: milestone ?? (stages.some(stage => stage.id !== 'full') || lines.some(item => item.pct) ? '' : null),
    items: [
      // Billed in one go, it names the work itself, because there is no stage to name.
      ...stages.map(stage => ({ description: `${project?.name ?? 'Project'}: ${stage.id === 'full' ? stage.quotation.items.map(item => item.description).join(', ') : stage.label}${stage.quotation.sent_on ? ` (${stage.quotation.code})` : ''}`, milestone: stage.id === 'full' ? null : `${stage.pct}%`, amount: amount(stage.amount) })),
      ...(fee > staged || (!stages.length && !lines.length && !input.reimbursements?.length) ? [{ description: text(...(stages.length && services.length ? work.slice(1) : work)).join(' + ') || (lines.length ? 'Other Charges' : 'Services'), milestone, amount: amount(fee - staged) }] : []),
      // A project billed only for its expenses has an empty line of its own, which is not printed.
      ...lines.filter(item => !item.project_id || invoiceItemAmount(item)).map(item => (item.project_id || item.service_id) && item.quantity === 1 && !item.unit && !item.discount_pct && item.pricing === 'fixed'
        ? { description: item.description, milestone: item.pct ? `${item.pct}%` : null, amount: amount(invoiceItemAmount(item)) } : ({ description: item.description, milestone: null,
        quantity: item.unit ? `${item.quantity} ${item.unit}` : String(item.quantity),
        rate: amount(item.rate), discount: lineDiscountLabel(item.discount_pct), amount: amount(invoiceItemAmount(item)) })),
      ...(input.reimbursements ?? []).map(item => ({ description: `${item.description} (reimbursable)`, milestone: null, amount: amount(item.billed_amount ?? item.project_amount ?? 0) })),
    ] as DocumentItem[],
    totals,
    balance: amount(paid ? 0 : calc.receivable, calc.paid_currency),
    payments: receipts.length > 1 || (receipts.length === 1 && !paid) ? receipts.map(payment => {
      const into = account.get(payment.bank_account_id)
      return { date: payment.date_received ? showDate(payment.date_received) : '', method: into?.kind === 'cash' ? 'Cash' : into?.bank_name ?? 'Bank', amount: amount(payment.amount, payment.currency) }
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
  const itemized = doc.items.some(item => item.rate != null)
  return {
    fileName: `${safeFile(doc.code)}_${safeFile(input.customer.client_name) || 'Customer'}.pdf`,
    html: page(doc, `${esc(doc.code)} &nbsp; | &nbsp; ${esc(doc.date)} &nbsp; | &nbsp; ${esc(doc.currency)}${doc.orderCode ? ' &nbsp; | &nbsp; ' + esc(doc.orderCode) : ''}`, `
      <table class="parties"><tr><td><h2>From</h2>${line(...doc.from)}</td><td><h2>Bill To</h2>${line(...doc.billTo)}${logoImage(doc.customerLogo, 'party-logo')}</td></tr></table>
      ${doc.facts.length ? `<p>${doc.facts.map(([label, value]) => `${esc(label)}: <strong>${esc(value)}</strong>`).join(' &nbsp; | &nbsp; ')}</p>` : ''}
      <table class="items"><thead><tr><th>Description</th>${doc.milestone != null ? '<th>Share</th>' : ''}${itemized ? '<th class="right">Quantity</th><th class="right">Rate</th>' : ''}<th class="right">Amount</th></tr></thead><tbody>
      ${doc.items.map(item => `<tr><td>${line(item.description, item.discount)}</td>${doc.milestone != null ? `<td>${esc(item.milestone)}</td>` : ''}${itemized ? `<td class="right">${esc(item.quantity)}</td><td class="right">${item.rate ? money(item.rate) : ''}</td>` : ''}<td class="right">${money(item.amount)}</td></tr>`).join('')}</tbody></table>
      <table class="totals">${doc.totals.map(row => `<tr><td>${esc(row.label)}</td><td class="right">${money(row.amount)}</td></tr>`).join('')}
      <tr><td><strong>Balance Due</strong></td><td class="right"><strong>${money(doc.balance)}</strong></td></tr>
      <tr><td>Status</td><td class="right"><strong>${doc.status}</strong></td></tr></table>
      ${doc.payments.length ? `<div class="payments"><h2>Payments Received</h2><table><thead><tr><th>Date</th><th>Method</th><th class="right">Amount</th></tr></thead><tbody>${doc.payments.map(payment => `<tr><td>${esc(payment.date)}</td><td>${esc(payment.method)}</td><td class="right">${money(payment.amount)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${doc.payTo ? `<div class="bank"><h2>${doc.payTo.title}</h2>${line(...doc.payTo.lines)}${doc.payTo.details.map(([label, value]) => field(label, value)).join('')}</div>` : ''}
      ${doc.enquiries ? `<footer>Invoice Enquiries: ${esc(doc.enquiries)}</footer>` : ''}`),
  }
}
