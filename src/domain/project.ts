import { formatAmount, formatMoney, HIDDEN_AMOUNT, hideMoney, roundDecimal } from './money'
import { settleIn, type InvoiceCalculation } from './invoice'
import { invoiceProjectIds, projectLineShare } from './invoiceItems'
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
  const linked = invoices.filter(({ invoice }) => invoiceProjectIds(invoice).includes(project.id))
  const invoiceIds = new Set(linked.map(({ invoice }) => invoice.id))
  const receipts = new Map<string, { settled: number; legacyCredit: number }>()
  for (const payment of payments) {
    if (payment.status !== 'Received' || !invoiceIds.has(payment.invoice_id)) continue
    const totals = receipts.get(payment.invoice_id) ?? { settled: 0, legacyCredit: 0 }
    receipts.set(payment.invoice_id, { settled: totals.settled + (payment.settled_invoice_ccy ?? 0), legacyCredit: totals.legacyCredit + (payment.project_credit ?? 0) })
  }
  let received = 0

  let approvedShortfall = 0
  let paid_bonus = 0
  let paid_milestone_pct: number | null = null
  for (const { invoice, calculation } of linked) {
    const inProjectCurrency = invoice.currency === currency
    const receipt = receipts.get(invoice.id)
    if (invoice.project_id === project.id) received += receipt?.legacyCredit ?? 0
    else if (inProjectCurrency) received += projectLineShare(invoice, project.id, Math.min(invoice.billed_amount, Math.max(0, receipt?.settled ?? 0)))
    if (inProjectCurrency && calculation.approved_shortfall > 0) {
      // An accepted shortfall closes that part of the project too, in the invoice's own terms.
      const shortfall = settleIn(invoice, calculation.paid_currency, calculation.approved_shortfall)
      const share = invoice.service_ids.length === 0 && !invoice.reimbursement_amount ? 1 : calculation.project_share
      if (shortfall != null) {
        if (invoice.project_id === project.id && share != null) approvedShortfall += roundDecimal(shortfall * share)
        else if (invoice.project_id !== project.id) {
          approvedShortfall += projectLineShare(invoice, project.id, invoice.billed_amount) -
            projectLineShare(invoice, project.id, Math.max(0, invoice.billed_amount - shortfall))
        }
      }
    }
    if (inProjectCurrency && invoice.project_id === project.id) {
      // Only the legacy planned bonus was included in the stored project credit.
      paid_bonus += Math.min(invoice.bonus_received ?? 0, Math.max(0, (receipt?.settled ?? 0) - invoice.billed_amount))
    }
    if (calculation.paid_milestone_pct != null) {
      paid_milestone_pct = (paid_milestone_pct ?? 0) + calculation.paid_milestone_pct
    }
  }

  const balance = expected == null ? null : Math.max(0, expected - received - approvedShortfall + paid_bonus)
  return { currency, expected, received, balance, paid_milestone_pct, paid_bonus, counts_as: CLASSIFICATION[project.status] }
}

export type ProjectCalculation = ReturnType<typeof calculateProject>

/** What a project has been paid, as one statement: the amount that matters now, then the rest of the sentence. */
export function receivedSoFar({ currency, expected, received, balance }: Pick<ProjectCalculation, 'currency' | 'expected' | 'received' | 'balance'>, hidden = false): { amount: string; rest: string } {
  const money = hidden ? hideMoney : formatMoney
  if (!currency || (!expected && received <= 0)) return { amount: 'No Quote', rest: '' }
  if (!expected) return { amount: money(received, currency), rest: 'received' }
  if (balance === 0) return { amount: money(received, currency), rest: 'received in full' }
  if (received <= 0) return { amount: money(expected, currency), rest: 'quoted' }
  return { amount: money(received, currency), rest: `of ${hidden ? HIDDEN_AMOUNT : formatAmount(expected, currency)} received` }
}

/**
 * The part of the quoted fee that is on no invoice, or null without a quote. Services and reimbursed costs on an
 * invoice are not part of the fee.
 */
export function uninvoicedFee(
  project: Pick<Project, 'id' | 'contract_currency'>, expected: number | null,
  invoices: readonly { invoice: Invoice; calculation: Pick<InvoiceCalculation, 'service_subtotal'> }[],
): number | null {
  if (expected == null || expected <= 0) return null
  let invoiced = 0
  for (const { invoice, calculation } of invoices) {
    if (invoice.currency !== project.contract_currency) continue
    if (invoice.project_id !== project.id) {
      invoiced += projectLineShare(invoice, project.id, invoice.billed_amount)
      continue
    }
    if (invoice.service_ids.length && calculation.service_subtotal == null) continue
    invoiced += invoice.billed_amount - (calculation.service_subtotal ?? 0) - (invoice.reimbursement_amount ?? 0)
  }
  return Math.max(0, expected - invoiced)
}

/** Whether a project belongs in the list for a new invoice: quoted or started, with some of its fee or a billable expense still on no invoice. */
export function isBillable(project: Pick<Project, 'status'>, left: number | null, expenses: number): boolean {
  return project.status !== 'In Discussion' && project.status !== 'Rejected' && ((left ?? 0) >= 100 || expenses > 0)
}

/** Whether the invoices already bill the whole quoted fee. Under 1.00 left over from splitting milestones counts as fully invoiced. */
export function isFullyInvoiced(...of: Parameters<typeof uninvoicedFee>): boolean {
  const left = uninvoicedFee(...of)
  return left != null && left < 100
}
