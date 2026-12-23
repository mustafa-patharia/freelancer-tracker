import { roundDecimal } from './money'
import type { CalculatedPayment, Currency, Invoice, MinorUnits } from './types'
import type { InvoiceStatus } from './types'

export interface BilledService {
  id: string
  currency: Currency
  amount: MinorUnits | null
}

/** The currencies an invoice can be paid in: its own, then its second currency if it has one. */
export function payableCurrencies(invoice: Pick<Invoice, 'currency' | 'alt_currency' | 'alt_amount'>): Currency[] {
  return invoice.alt_currency && invoice.alt_amount != null && invoice.alt_currency !== invoice.currency
    ? [invoice.currency, invoice.alt_currency] : [invoice.currency]
}

/** What the invoice asks for in `currency`, or null when it cannot be paid in that currency. */
export function amountDueIn(
  invoice: Pick<Invoice, 'currency' | 'billed_amount' | 'alt_currency' | 'alt_amount'>, currency: Currency,
): MinorUnits | null {
  if (currency === invoice.currency) return invoice.billed_amount
  return currency === invoice.alt_currency && invoice.alt_amount != null ? invoice.alt_amount : null
}

/**
 * The invoice-currency share an amount in `currency` covers. Paying the second-currency amount in
 * full covers the billed amount in full; part of it covers the same part. No market rate is used.
 */
export function settleIn(
  invoice: Pick<Invoice, 'currency' | 'billed_amount' | 'alt_currency' | 'alt_amount'>, currency: Currency, amount: MinorUnits,
): MinorUnits | null {
  if (currency === invoice.currency) return amount
  const due = amountDueIn(invoice, currency)
  return due == null || due <= 0 ? null : roundDecimal(amount * invoice.billed_amount / due)
}

/** Services are billed in the invoice currency only; one in another currency leaves the subtotal unknown. */
export function calculateServiceSubtotal(
  invoice: Pick<Invoice, 'service_ids' | 'currency' | 'billed_service_amount'>, services: readonly BilledService[],
): MinorUnits | null {
  const ids = new Set(invoice.service_ids)
  if (!ids.size) return null
  if (invoice.billed_service_amount != null) return invoice.billed_service_amount
  let total = 0
  for (const id of ids) {
    const service = services.find(item => item.id === id)
    if (service?.amount == null || service.currency !== invoice.currency) return null
    total += service.amount
  }
  return total
}

export function calculatePaidBonus(
  invoice: Pick<Invoice, 'bonus_received' | 'billed_amount'>, applied: MinorUnits,
): MinorUnits | null {
  return invoice.bonus_received == null
    ? null
    : Math.min(invoice.bonus_received, Math.max(0, applied - invoice.billed_amount))
}

export function calculateProjectShare(
  invoice: Pick<Invoice, 'project_id' | 'service_ids' | 'billed_amount' | 'reimbursement_amount'>,
  serviceSubtotal: MinorUnits | null, paidBonus: MinorUnits | null,
): number | null {
  const { billed_amount: billed } = invoice
  const reimbursement = invoice.reimbursement_amount ?? 0
  if (invoice.project_id == null || (!invoice.service_ids.length && !reimbursement) ||
      (invoice.service_ids.length > 0 && serviceSubtotal == null) || billed <= 0) return null
  const nonProject = (serviceSubtotal ?? 0) + reimbursement
  if (nonProject < 0 || nonProject > billed) return null
  const gross = billed + (paidBonus ?? 0)
  return (gross - nonProject) / gross
}

/**
 * Where an invoice stands. The balance is counted in the currency it is being paid in, against the
 * amount the invoice asks for in that currency, so a second-currency payment is never converted.
 */
function invoiceSettlement(invoice: Invoice, payments: readonly CalculatedPayment[]) {
  const received = payments.filter(payment =>
    payment.invoice_id === invoice.id && payment.status === 'Received',
  )
  const applied = received.reduce((total, payment) => total + (payment.settled_invoice_ccy ?? 0), 0)
  const live = received.filter(payment => payment.reverses_payment_id == null && payment.voided_at == null)
  const paid_currency = live.at(-1)?.currency ?? invoice.currency
  const due = amountDueIn(invoice, paid_currency) ?? invoice.billed_amount
  const paid = received
    .filter(payment => payment.currency === paid_currency)
    .reduce((total, payment) => total + payment.amount, 0)
  const receivable = Math.max(0, due - paid)
  const unsettled = received.some(payment => payment.amount > 0 && payment.settled_invoice_ccy == null)
  return { applied, receivable, paid_currency, unsettled }
}

/** A shortfall under 1.00 in the currency paid can be accepted as paid. */
export function shortPayPrompt(invoice: Invoice, payments: readonly CalculatedPayment[]) {
  const { receivable, paid_currency } = invoiceSettlement(invoice, payments)
  return receivable > 0 && receivable < 100 ? { shortfall: receivable, currency: paid_currency } : null
}

export function calculateInvoice(
  invoice: Invoice, payments: readonly CalculatedPayment[], services: readonly BilledService[] = [],
) {
  const { applied, receivable, paid_currency, unsettled } = invoiceSettlement(invoice, payments)
  const approved_shortfall = invoice.short_pay_approved_at != null && invoice.short_pay_amount === receivable
    ? receivable : 0
  const status: InvoiceStatus = receivable === 0 || approved_shortfall > 0
    ? 'PAID'
    : applied > 0 ? 'PARTIALLY PAID' : unsettled ? 'RECEIVED' : 'UNPAID'
  const paid_milestone_pct = status === 'PAID' && invoice.project_id != null ? invoice.invoice_pct : null
  const paid_bonus = calculatePaidBonus(invoice, applied)
  const service_subtotal = calculateServiceSubtotal(invoice, services)
  const project_share = calculateProjectShare(invoice, service_subtotal, paid_bonus)
  const pdf_title = status === 'PAID' ? 'Payment receipt' : 'Invoice'
  return {
    applied, receivable, paid_currency, approved_shortfall, status, paid_milestone_pct, paid_bonus,
    service_subtotal, project_share, pdf_title,
  }
}

export type InvoiceCalculation = ReturnType<typeof calculateInvoice>
