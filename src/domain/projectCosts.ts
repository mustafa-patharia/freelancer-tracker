import { roundDecimal } from './money'

/** The quote never changes because a purchase was made. Extra costs can be recovered once invoiced. */
export function calculateProjectCosts(
  expected: number | null,
  received: number,
  expenses: readonly { cost_treatment: 'included' | 'excluded' | null; project_amount: number | null; invoice_id: string | null }[],
  invoices: readonly { billed: number; reimbursement: number; applied: number }[],
) {
  let included = 0, extra = 0, unbilled = 0
  for (const item of expenses) {
    const amount = item.project_amount ?? 0
    if (item.cost_treatment === 'included') included += amount
    if (item.cost_treatment === 'excluded') {
      extra += amount
      if (!item.invoice_id) unbilled += amount
    }
  }
  const reimbursed = invoices.reduce((sum, invoice) => sum + (invoice.billed > 0
    ? roundDecimal(invoice.reimbursement * Math.min(1, Math.max(0, invoice.applied / invoice.billed))) : 0), 0)
  return {
    included, extra, unbilled, reimbursed, totalCost: included + extra,
    totalBillable: expected == null ? null : expected + extra,
    expectedNet: expected == null ? null : expected - included,
    cashNet: received + reimbursed - included - extra,
  }
}
