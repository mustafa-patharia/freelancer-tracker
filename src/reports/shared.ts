import type { Repositories } from '../data/repositories'
import { gstinState, invoiceGst, roundDecimal, type Currency, type Invoice } from '../domain'

export const sum = <T>(rows: readonly T[], of: (row: T) => number) => rows.reduce((total, row) => total + of(row), 0)
export const inRange = (day: string, { from, to }: { from: string; to: string }) => day >= from && day <= to

/** Amounts added up by name, in the order they first appear. */
export function named() {
  const values = new Map<string, number>()
  return {
    add: (name: string, amount: number) => { if (amount) values.set(name, (values.get(name) ?? 0) + amount) },
    get: (name: string) => values.get(name) ?? 0,
    rows: () => [...values].filter(([, amount]) => amount !== 0),
    total: () => sum([...values.values()], value => value),
  }
}
export type Named = ReturnType<typeof named>

/** The state in the business GSTIN. Null when the saved tax ID is a PAN or nothing. */
export const businessState = (repos: Repositories) => gstinState(repos.settings.get('tax_id'))
export const invoiceTax = (invoice: Invoice, state: string | null) => invoiceGst(invoice, state)

export interface PurchaseGstRow { day: string; name: string; gstin: string | null; amount: number; gst: number; link: { path: '/bill-detail' | '/expense-detail'; id: string } }
/** GST paid on business bills and expenses. A refund gives back its share of the GST too. */
export function purchaseGst({ repos, from, to, currency }: { repos: Repositories; from: string; to: string; currency: Currency }): PurchaseGstRow[] {
  const refunded = named()
  for (const row of repos.moneyIn.list()) if (row.expense_id) refunded.add(row.expense_id, row.amount)
  return [
    ...repos.payables.list().filter(row => row.kind === 'business').map(row => ({ id: row.id, path: '/bill-detail' as const, day: row.bill_date, name: row.vendor, back: 0, row })),
    ...repos.expenseItems.list().filter(row => row.kind !== 'personal').map(row => ({ id: row.id, path: '/expense-detail' as const, day: row.expense_date, name: row.description, back: refunded.get(row.id), row })),
  ].filter(({ row, day }) => row.currency === currency && !!row.gst_amount && inRange(day, { from, to })).map(({ id, path, day, name, back, row }) => ({
    day, name, gstin: row.vendor_gstin ?? null, amount: row.amount - back, gst: row.gst_amount! - roundDecimal(row.gst_amount! * back / row.amount), link: { path, id },
  })).filter(row => row.gst > 0).sort((a, b) => a.day.localeCompare(b.day))
}
