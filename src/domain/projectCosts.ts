import { roundDecimal } from './money'

/** Net project cost with optional markup for a new reimbursement. */
export function billableAmount(expense: { project_amount: number | null; amount: number }, refunded: number, markup = 0) {
  const projectAmount = expense.project_amount ?? 0
  const net = projectAmount - (refunded ? roundDecimal(projectAmount * refunded / expense.amount) : 0)
  return roundDecimal(net * (1 + markup))
}

/** The quote never changes because a purchase was made. Extra costs can be recovered once invoiced. */
export function calculateProjectCosts(
  expected: number | null,
  received: number,
  expenses: readonly { cost_treatment: 'included' | 'excluded' | null; project_amount: number | null; invoice_id: string | null; id?: string; amount?: number; billed_amount?: number | null }[],
  invoices: readonly { billed: number; reimbursement: number; applied: number }[],
  refunds: readonly { expense_id?: string | null; amount: number }[] = [],
) {
  let included = 0, extra = 0, unbilled = 0, billable = 0
  const refunded = new Map<string, number>()
  for (const row of refunds) if (row.expense_id) refunded.set(row.expense_id, (refunded.get(row.expense_id) ?? 0) + row.amount)
  for (const item of expenses) {
    const amount = item.id && item.amount
      ? billableAmount({ project_amount: item.project_amount, amount: item.amount }, refunded.get(item.id) ?? 0)
      : item.project_amount ?? 0
    if (item.cost_treatment === 'included') included += amount
    if (item.cost_treatment === 'excluded') {
      extra += amount
      billable += item.billed_amount ?? amount
      if (!item.invoice_id) unbilled += amount
    }
  }
  const reimbursed = invoices.reduce((sum, invoice) => sum + (invoice.billed > 0
    ? roundDecimal(invoice.reimbursement * Math.min(1, Math.max(0, invoice.applied / invoice.billed))) : 0), 0)
  return {
    included, extra, unbilled, reimbursed, totalCost: included + extra,
    totalBillable: expected == null ? null : expected + billable,
    expectedNet: expected == null ? null : expected - included,
    cashNet: received + reimbursed - included - extra,
  }
}
