import { roundDecimal } from './money'
import { settleIn, type InvoiceCalculation } from './invoice'
import type { CalculatedPayment, Invoice, Project, ProjectClassification, ProjectStatus } from './types'

const CLASSIFICATION: Record<ProjectStatus, ProjectClassification> = {
  Completed: 'Committed',
  'In Progress': 'Committed',
  'Quotation Sent': 'Pipeline',
  'In Discussion': 'Pipeline',
  Rejected: 'Excluded',
}

export interface ProjectInvoice {
  invoice: Invoice
  calculation: Pick<InvoiceCalculation, 'paid_milestone_pct' | 'paid_bonus' | 'approved_shortfall' | 'paid_currency' | 'project_share'>
}

/** A project's money, all in its own contract currency. Nothing is converted. */
export function calculateProject(
  project: Project, invoices: readonly ProjectInvoice[], payments: readonly CalculatedPayment[],
) {
  const currency = project.contract_currency
  const expected = project.fixed_fee ?? (project.agreed_hours == null || project.rate_per_hour == null
    ? null : roundDecimal(project.agreed_hours * project.rate_per_hour))
  const linked = invoices.filter(({ invoice }) => invoice.project_id === project.id)
  const invoiceIds = new Set(linked.map(({ invoice }) => invoice.id))
  let received = 0
  for (const payment of payments) {
    if (payment.status === 'Received' && invoiceIds.has(payment.invoice_id)) received += payment.project_credit ?? 0
  }

  let approvedShortfall = 0
  let paid_bonus = 0
  let paid_milestone_pct: number | null = null
  for (const { invoice, calculation } of linked) {
    const inProjectCurrency = invoice.currency === currency
    if (inProjectCurrency && calculation.approved_shortfall > 0) {
      // An accepted shortfall closes that part of the project too, in the invoice's own terms.
      const shortfall = settleIn(invoice, calculation.paid_currency, calculation.approved_shortfall)
      const share = invoice.service_ids.length === 0 && !invoice.reimbursement_amount ? 1 : calculation.project_share
      if (shortfall != null && share != null) approvedShortfall += roundDecimal(shortfall * share)
    }
    if (inProjectCurrency) paid_bonus += calculation.paid_bonus ?? 0
    if (calculation.paid_milestone_pct != null) {
      paid_milestone_pct = (paid_milestone_pct ?? 0) + calculation.paid_milestone_pct
    }
  }

  const balance = expected == null ? null : Math.max(0, expected - received - approvedShortfall + paid_bonus)
  return { currency, expected, received, balance, paid_milestone_pct, paid_bonus, counts_as: CLASSIFICATION[project.status] }
}

export type ProjectCalculation = ReturnType<typeof calculateProject>
