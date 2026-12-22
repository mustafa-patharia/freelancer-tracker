import { calculatePaidBonus, calculateProjectShare, calculateServiceSubtotal, settleIn } from './invoice'
import type { BilledService } from './invoice'
import { roundDecimal } from './money'
import type { Currency, Invoice, Payment, PaymentSnapshot, Project } from './types'

export interface PaymentContext {
  invoice: Invoice
  bank_currency: Currency
  project?: Pick<Project, 'id' | 'contract_currency'> | null
  services?: readonly BilledService[]
}

/**
 * Calculates a receipt or a Pending preview. No exchange rate is used: a payment is in its bank's
 * currency, which must be the invoice currency or the invoice's second currency.
 */
export function calculatePaymentSnapshot(payment: Payment, context: PaymentContext): PaymentSnapshot {
  const { invoice, bank_currency: currency, project } = context
  const received = payment.status === 'Received'
  const settled_invoice_ccy = received && payment.amount > 0 ? settleIn(invoice, currency, payment.amount) : null

  const projectCurrency = project && project.id === invoice.project_id ? project.contract_currency : null
  let project_credit = null
  if (received && projectCurrency === invoice.currency && settled_invoice_ccy != null) {
    const paidBonus = calculatePaidBonus(invoice, settled_invoice_ccy)
    const recognized = Math.min(settled_invoice_ccy, invoice.billed_amount + (paidBonus ?? 0))
    if (invoice.service_ids.length === 0 && !invoice.reimbursement_amount) project_credit = recognized
    else {
      const share = calculateProjectShare(
        invoice, calculateServiceSubtotal(invoice, context.services ?? []),
        paidBonus,
      )
      project_credit = share == null ? null : roundDecimal(recognized * share)
    }
  }
  return { currency, settled_invoice_ccy, project_credit }
}
