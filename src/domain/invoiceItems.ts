import { roundDecimal } from './money'
import type { Invoice, InvoiceItem } from './types'

type LinePrice = Pick<InvoiceItem, 'quantity' | 'rate' | 'discount_pct'>

export function validLineDiscount(percent: number | undefined) {
  return percent === undefined || (Number.isFinite(percent) && percent >= 0 && percent <= 100 && roundDecimal(percent, 2) === percent)
}

export const lineDiscountLabel = (percent: number | undefined) => percent ? `${percent}% discount` : null

export function invoiceItemAmount(item: LinePrice) {
  const gross = roundDecimal(item.quantity * item.rate)
  if (!Number.isSafeInteger(gross) || !validLineDiscount(item.discount_pct)) return NaN
  return gross - roundDecimal(gross * ((item.discount_pct ?? 0) / 100))
}

export function invoiceItemsTotal(items: readonly InvoiceItem[]) {
  return items.reduce((sum, item) => sum + invoiceItemAmount(item), 0)
}

export function invoiceItems(invoice: Pick<Invoice, 'line_items'> & Partial<Pick<Invoice, 'service_ids'>>): InvoiceItem[] {
  if (!invoice.line_items) return []
  const lines = JSON.parse(invoice.line_items) as InvoiceItem[]
  const services = invoice.service_ids && new Set(invoice.service_ids)
  // If sync resolves a duplicate service link, keep the billed description and price on both documents.
  return services ? lines.map(item => item.service_id && !services.has(item.service_id) ? { ...item, service_id: undefined } : item) : lines
}

export function invoiceProjectIds(invoice: Pick<Invoice, 'line_items' | 'project_id'>): string[] {
  const ids = invoiceItems(invoice).flatMap(item => item.project_id ? [item.project_id] : [])
  if (invoice.project_id) ids.unshift(invoice.project_id)
  return [...new Set(ids)]
}

export function invoiceServiceAmount(invoice: Pick<Invoice, 'line_items' | 'service_ids' | 'billed_service_amount'>, serviceId: string): number | null {
  const line = invoiceItems(invoice).find(item => item.service_id === serviceId)
  if (line) return invoiceItemAmount(line)
  return invoice.service_ids.length === 1 && invoice.service_ids[0] === serviceId ? invoice.billed_service_amount ?? null : null
}

/** Allocate a collected amount across invoice lines, with each rounded boundary shared by adjacent lines. */
export function projectLineShare(invoice: Pick<Invoice, 'line_items' | 'billed_amount'>, project: string, collected: number) {
  if (invoice.billed_amount <= 0) return 0
  let offset = 0, share = 0
  const covered = (amount: number) => roundDecimal(amount * collected / invoice.billed_amount)
  for (const item of invoiceItems(invoice)) {
    const amount = invoiceItemAmount(item)
    if (item.project_id === project) share += covered(offset + amount) - covered(offset)
    offset += amount
  }
  return share
}
