import type { CustomerRow, ProjectRow } from '../data/types'
import { calculateQuotation, deliveryDate, itemAmount, lineDiscountLabel, quotationStages, quotationStanding, stepEnds, type MinorUnits, type Quotation } from '../domain'
import { showDate } from '../domain/dates'
import { businessLines, contact, esc, line, logoImage, money, page, safeFile, text, type Money } from './page'

export interface QuotationContent { quotation: Quotation; project: ProjectRow; customer: CustomerRow; profile: Record<string, string | null> }

const daysText = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`

/** Everything a quotation says, once. The PDF and the preview in the app both print this. */
export function quotationDocument({ quotation, project, customer, profile }: QuotationContent, today: string) {
  const amount = (value: MinorUnits): Money => ({ value, currency: quotation.currency })
  const { subtotal, tax, total } = calculateQuotation(quotation), approved = quotation.status === 'Approved', additional = quotation.kind === 'additional'
  const name = additional ? 'Additional Work' : 'Quotation'
  return {
    logo: profile.business_logo ?? null, customerLogo: customer.logo_uri, title: approved ? `Confirmed ${name}` : name, status: quotationStanding(quotation, today),
    code: quotation.code, date: showDate(quotation.quote_date), currency: quotation.currency, project: project.name,
    /** The one date that matters now: when it was agreed, or until when it can be. */
    standing: approved ? `Approved on ${showDate(quotation.approved_on!)}` : quotation.valid_until ? `Valid until ${showDate(quotation.valid_until)}` : null,
    from: businessLines(profile),
    to: text(customer.billing_name || customer.client_name, customer.billing_address, contact(customer.billing_email, customer.mobile), customer.tax_id ? `Tax ID: ${customer.tax_id}` : null, customer.website),
    items: quotation.items.map(item => ({ description: item.description, quantity: `${item.quantity}${item.unit ? ' ' + item.unit : ''}`, rate: amount(item.rate),
      discount: lineDiscountLabel(item.discount_pct), amount: amount(itemAmount(item)) })),
    totals: [
      ...(quotation.discount || tax ? [{ label: 'Subtotal', amount: amount(subtotal) }] : []),
      ...(quotation.discount ? [{ label: 'Discount', amount: amount(-quotation.discount) }] : []),
      ...(tax ? [{ label: `${quotation.tax_label ?? 'Tax'} ${quotation.tax_pct}%`, amount: amount(tax) }] : []),
    ],
    total: amount(total),
    delivery: quotation.delivery_days == null ? null : additional ? `Adds ${daysText(quotation.delivery_days)} to the project` : approved ? `By ${showDate(deliveryDate([quotation])!)}` : `${daysText(quotation.delivery_days)} from approval`,
    timeline: stepEnds(quotation).map(step => ({ label: step.label, days: daysText(step.days), by: step.by && showDate(step.by) })),
    stages: quotation.stages.length ? quotationStages(quotation).map(stage => ({ label: stage.label, pct: `${stage.pct}%`, amount: amount(stage.amount) })) : [],
    words: ([['Scope', quotation.scope], ['Exclusions', quotation.exclusions], ['Terms', quotation.terms]] as const).flatMap(([label, value]) => value ? [{ label, text: value }] : []),
    enquiries: contact(profile.billing_email, profile.phone),
  }
}

export function quotationPdf(input: QuotationContent, today: string) {
  const doc = quotationDocument(input, today), [scope, rest] = [doc.words.filter(item => item.label === 'Scope'), doc.words.filter(item => item.label !== 'Scope')]
  const words = (items: typeof doc.words) => items.map(item => `<div class="words"><h2>${item.label}</h2>${line(item.text)}</div>`).join('')
  return {
    fileName: `${safeFile(input.quotation.code)}_${safeFile(input.customer.client_name) || 'Customer'}.pdf`,
    html: page(doc, [doc.code, doc.date, doc.standing].filter(Boolean).map(esc).join(' &nbsp; | &nbsp; '), `
      <table class="parties"><tr><td><h2>From</h2>${line(...doc.from)}</td><td><h2>Prepared For</h2>${line(...doc.to)}${logoImage(doc.customerLogo, 'party-logo')}</td></tr></table>
      <div class="words"><h2>Project</h2>${esc(doc.project)}</div>${words(scope)}
      <table class="items"><thead><tr><th>Description</th><th class="right">Quantity</th><th class="right">Rate</th><th class="right">Amount</th></tr></thead><tbody>
      ${doc.items.map(item => `<tr><td>${line(item.description, item.discount)}</td><td class="right">${esc(item.quantity)}</td><td class="right">${money(item.rate)}</td><td class="right">${money(item.amount)}</td></tr>`).join('')}</tbody></table>
      <table class="totals">${doc.totals.map(row => `<tr><td>${esc(row.label)}</td><td class="right">${money(row.amount)}</td></tr>`).join('')}
      <tr><td><strong>Total</strong></td><td class="right"><strong>${money(doc.total)}</strong></td></tr></table>
      ${doc.delivery ? `<div class="payments words"><h2>Delivery Timeline</h2>${doc.timeline.length ? `<table>${doc.timeline.map(step => `<tr><td>${esc(step.label)}</td><td class="right">${esc(step.days)}${step.by ? `, by ${esc(step.by)}` : ''}</td></tr>`).join('')}<tr><td><strong>Delivery</strong></td><td class="right"><strong>${esc(doc.delivery)}</strong></td></tr></table>` : esc(doc.delivery)}</div>` : ''}
      ${doc.stages.length ? `<div class="payments words"><h2>Payment Schedule</h2><table>${doc.stages.map(stage => `<tr><td>${esc(stage.label)}</td><td class="right">${esc(stage.pct)}</td><td class="right">${money(stage.amount)}</td></tr>`).join('')}</table></div>` : ''}
      ${words(rest)}
      ${doc.enquiries ? `<footer>Quotation Enquiries: ${esc(doc.enquiries)}</footer>` : ''}`),
  }
}
