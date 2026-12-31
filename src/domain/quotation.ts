import { roundDecimal } from './money'
import type { Currency, Invoice, MinorUnits, ProjectStatus } from './types'

export const QUOTATION_STATUSES = ['Draft', 'Sent', 'Approved', 'Declined'] as const
export type QuotationStatus = typeof QUOTATION_STATUSES[number]
/** `additional` is work asked for after a project started. The approved original is never changed by it. */
export type QuotationKind = 'original' | 'additional'

export interface QuotationItem { id: string; description: string; quantity: number; unit: string; rate: MinorUnits }
/** A part of the price that is invoiced on its own, as a percentage of the total. */
export interface QuotationStage { id: string; label: string; pct: number }
/** A step of the delivery, with the days it takes. */
export interface QuotationStep { id: string; label: string; days: number }

export interface Quotation {
  id: string
  code: string
  project_id: string
  kind: QuotationKind
  status: QuotationStatus
  quote_date: string
  valid_until: string | null
  currency: Currency
  items: readonly QuotationItem[]
  discount: MinorUnits
  tax_label: string | null
  tax_pct: number | null
  scope: string | null
  exclusions: string | null
  terms: string | null
  /** Days from approval. On additional work, the days it adds to the project. */
  delivery_days: number | null
  timeline: readonly QuotationStep[]
  stages: readonly QuotationStage[]
  sent_on: string | null
  approved_on: string | null
}

export const itemAmount = (item: Pick<QuotationItem, 'quantity' | 'rate'>): MinorUnits => roundDecimal(item.quantity * item.rate)

export function calculateQuotation({ items, discount, tax_pct }: Pick<Quotation, 'items' | 'discount' | 'tax_pct'>) {
  const subtotal = items.reduce((sum, item) => sum + itemAmount(item), 0)
  const taxable = Math.max(0, subtotal - discount)
  const tax = roundDecimal(taxable * (tax_pct ?? 0) / 100)
  return { subtotal, tax, total: taxable + tax }
}

/** What each payment stage comes to. The last one takes what rounding leaves, so they always add up to the total. */
export function quotationStages(quotation: Pick<Quotation, 'items' | 'discount' | 'tax_pct' | 'stages'>): (QuotationStage & { amount: MinorUnits })[] {
  const { total } = calculateQuotation(quotation)
  if (total <= 0) return []
  const stages = quotation.stages.length ? quotation.stages : [{ id: 'full', label: 'Full Payment', pct: 100 }]
  let left = total
  return stages.map((stage, index) => {
    const amount = index === stages.length - 1 ? left : Math.min(left, roundDecimal(total * stage.pct / 100))
    left -= amount
    return { ...stage, amount }
  })
}

/** An unanswered quotation past its validity reads as Expired. Nothing is saved for it. */
export function quotationStanding({ status, valid_until }: Pick<Quotation, 'status' | 'valid_until'>, today: string): QuotationStatus | 'Expired' {
  return status === 'Sent' && valid_until != null && valid_until < today ? 'Expired' : status
}

const addDays = (day: string, days: number) => new Date(Date.parse(day + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10)

/** The days each step ends after, counted from the start. */
export function stepEnds(quotation: Pick<Quotation, 'timeline' | 'kind' | 'approved_on'>): (QuotationStep & { ends: number; by: string | null })[] {
  let ends = 0
  return quotation.timeline.map(step => {
    ends += step.days
    return { ...step, ends, by: quotation.approved_on && quotation.kind === 'original' ? addDays(quotation.approved_on, ends) : null }
  })
}

/** When the project is due: the original's days from its approval, plus the days of every approved addition. */
export function deliveryDate(quotations: readonly Pick<Quotation, 'kind' | 'status' | 'approved_on' | 'delivery_days'>[]): string | null {
  const approved = quotations.filter(item => item.status === 'Approved')
  const original = approved.find(item => item.kind === 'original')
  if (!original?.approved_on || original.delivery_days == null) return null
  return addDays(original.approved_on, approved.reduce((days, item) => days + (item.delivery_days ?? 0), 0))
}

/** A project is quoted until its price is agreed or it is being invoiced. After that only additional work can be. */
export const canQuote = (status: ProjectStatus, quotations: readonly Pick<Quotation, 'kind' | 'status'>[], hasInvoices: boolean) =>
  status !== 'Completed' && !hasInvoices && !quotations.some(item => item.kind === 'original' && item.status === 'Approved')

// Stages on invoices ------------------------------------------------------------------------------------------------

export const stageKey = (quotationId: string, stageId: string) => `${quotationId}:${stageId}`

/** The payment stages an invoice bills. */
export function invoiceStages(invoice: Pick<Invoice, 'quote_stages'>): string[] {
  try {
    const keys: unknown = JSON.parse(invoice.quote_stages || '[]')
    return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : []
  } catch { return [] }
}

/** Every stage of the approved quotations, with the invoice that bills it. */
export function billingStages(quotations: readonly Quotation[], invoices: readonly Pick<Invoice, 'id' | 'quote_stages'>[]) {
  const billed = new Map(invoices.flatMap(invoice => invoiceStages(invoice).map(key => [key, invoice.id] as const)))
  return quotations.filter(item => item.status === 'Approved').flatMap(quotation => quotationStages(quotation).map(stage => {
    const key = stageKey(quotation.id, stage.id)
    return { ...stage, key, quotation, invoice_id: billed.get(key) ?? null }
  }))
}

/** The tax already inside an amount that was quoted with tax. */
export const taxWithin = (amount: MinorUnits, pct: number): MinorUnits => roundDecimal(amount * pct / (100 + pct))
