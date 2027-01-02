import { amountDueIn, calculatePaidBonus, calculateProjectShare, calculateServiceSubtotal, canTakePayment, paymentCredit, remainingIn, settleIn } from './invoice'
import type { BilledService } from './invoice'
import { roundDecimal } from './money'
import type { CalculatedPayment, Currency, Invoice, Payment, PaymentSnapshot, Project } from './types'

export interface PaymentContext {
  invoice: Invoice
  bank_currency: Currency
  project?: Pick<Project, 'id' | 'contract_currency'> | null
  services?: readonly BilledService[]
  /** The payments already recorded on this invoice. */
  payments?: readonly CalculatedPayment[]
}

/**
 * What the invoice still expects in `currency`: its balance and any bonus planned on it, or nothing once it
 * is settled. Money received above this is an extra payment. Null when the invoice cannot be paid in it.
 */
export function receiptBalanceIn(invoice: Invoice, payments: readonly CalculatedPayment[], currency: Currency): number | null {
  const balance = remainingIn(invoice, payments, currency)
  if (balance === null) return null
  if (!canTakePayment(invoice, payments)) return 0
  if (!invoice.bonus_received) return balance
  const applied = payments.reduce((total, payment) => payment.invoice_id === invoice.id && payment.status === 'Received'
    ? total + (payment.settled_invoice_ccy ?? 0) : total, 0)
  const planned = invoice.bonus_received - Math.max(0, applied - invoice.billed_amount)
  return balance + (currency === invoice.currency ? planned
    : roundDecimal((amountDueIn(invoice, currency) ?? 0) * planned / invoice.billed_amount))
}

/**
 * Calculates a receipt or a Pending preview. No exchange rate is used: a payment is in its bank's
 * currency, which must be the invoice currency or the invoice's second currency.
 *
 * The project's part is worked out on everything received so far, less what earlier payments already
 * credited. Splitting an invoice over several payments therefore credits exactly what one would.
 */
export function calculatePaymentSnapshot(payment: Payment, context: PaymentContext): PaymentSnapshot {
  const { invoice, bank_currency: currency, project } = context
  const received = payment.status === 'Received'
  const earlier = (context.payments ?? []).filter(other =>
    other.id !== payment.id && other.invoice_id === invoice.id && other.status === 'Received')
  const applied = earlier.reduce((total, other) => total + (other.settled_invoice_ccy ?? 0), 0)
  const credited = earlier.reduce((total, other) => total + (other.project_credit ?? 0), 0)

  const principal = paymentCredit(payment) - (payment.bonus_amount ?? 0)
  let settled_invoice_ccy = received && payment.amount > 0 ? settleIn(invoice, currency, principal) : null
  // Paying the exact remainder in the second currency closes the invoice, with no rounding left over.
  if (settled_invoice_ccy != null && applied > 0 && currency !== invoice.currency &&
      principal === remainingIn(invoice, earlier, currency) && principal > 0) settled_invoice_ccy = invoice.billed_amount - applied

  const projectCurrency = project && project.id === invoice.project_id ? project.contract_currency : null
  let project_credit = null
  if (received && projectCurrency === invoice.currency && settled_invoice_ccy != null) {
    const total = applied + settled_invoice_ccy
    const paidBonus = calculatePaidBonus(invoice, total)
    const recognized = Math.min(total, invoice.billed_amount + (paidBonus ?? 0))
    if (invoice.service_ids.length === 0 && !invoice.reimbursement_amount) project_credit = recognized - credited
    else {
      const share = calculateProjectShare(
        invoice, calculateServiceSubtotal(invoice, context.services ?? []),
        paidBonus,
      )
      project_credit = share == null ? null : roundDecimal(recognized * share) - credited
    }
  }
  return { currency, settled_invoice_ccy, project_credit }
}
