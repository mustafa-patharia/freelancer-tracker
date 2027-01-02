import { roundDecimal } from './money'
import type { CalculatedPayment, Currency, Invoice, MinorUnits } from './types'
import type { InvoiceStatus } from './types'

/** What a payment settles: the money that arrived and any TDS kept back from it. */
export const paymentCredit = (payment: Pick<CalculatedPayment, 'amount' | 'tds_amount'>): MinorUnits => payment.amount + (payment.tds_amount ?? 0)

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
 * Payments in both currencies are counted together through the share of the invoice each one covers.
 */
function invoiceSettlement(invoice: Invoice, payments: readonly CalculatedPayment[]) {
  const received = payments.filter(payment =>
    payment.invoice_id === invoice.id && payment.status === 'Received',
  )
  const applied = received.reduce((total, payment) => total + (payment.settled_invoice_ccy ?? 0), 0)
  const currencies = new Set(received
    .filter(payment => payment.reverses_payment_id == null && payment.voided_at == null && paymentCredit(payment) !== payment.bonus_amount)
    .map(payment => payment.currency))
  if (currencies.size > 1) {
    return {
      applied, receivable: Math.max(0, invoice.billed_amount - applied), paid_currency: invoice.currency,
      unsettled: received.some(payment => payment.amount > 0 && payment.settled_invoice_ccy == null),
    }
  }
  const paid_currency = [...currencies][0] ?? invoice.currency
  const due = amountDueIn(invoice, paid_currency) ?? invoice.billed_amount
  const paid = received
    .filter(payment => payment.currency === paid_currency)
    .reduce((total, payment) => total + paymentCredit(payment) - (payment.bonus_amount ?? 0), 0)
  const receivable = Math.max(0, due - paid)
  const unsettled = received.some(payment => payment.amount > 0 && payment.settled_invoice_ccy == null)
  return { applied, receivable, paid_currency, unsettled }
}

/** What is still to pay in `currency`, or null when the invoice cannot be paid in it. */
export function remainingIn(
  invoice: Invoice, payments: readonly CalculatedPayment[], currency: Currency,
): MinorUnits | null {
  const { applied, receivable, paid_currency } = invoiceSettlement(invoice, payments)
  if (currency === paid_currency) return receivable
  const due = amountDueIn(invoice, currency)
  if (due == null || invoice.billed_amount <= 0) return due
  return roundDecimal(due * Math.max(0, invoice.billed_amount - applied) / invoice.billed_amount)
}

/** An invoice takes payments until its total, and any bonus on it, is in or a shortfall is accepted. */
export function canTakePayment(invoice: Invoice, payments: readonly CalculatedPayment[]): boolean {
  const { applied, receivable } = invoiceSettlement(invoice, payments)
  if (receivable > 0) return invoice.short_pay_approved_at == null || invoice.short_pay_amount !== receivable
  return applied < invoice.billed_amount + (invoice.bonus_received ?? 0)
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
  const planned = calculatePaidBonus(invoice, applied)
  const actual = payments.reduce((sum, payment) => payment.invoice_id === invoice.id && payment.status === 'Received'
    ? sum + (settleIn(invoice, payment.currency, payment.bonus_amount ?? 0) ?? 0) : sum, 0)
  const paid_bonus = actual ? (planned ?? 0) + actual : planned
  const service_subtotal = calculateServiceSubtotal(invoice, services)
  const project_share = calculateProjectShare(invoice, service_subtotal, planned)
  const pdf_title = status === 'PAID' ? 'Payment Receipt' : 'Invoice'
  return {
    applied, receivable, paid_currency, approved_shortfall, status, paid_milestone_pct, paid_bonus,
    service_subtotal, project_share, pdf_title,
  }
}

export type InvoiceCalculation = ReturnType<typeof calculateInvoice>
