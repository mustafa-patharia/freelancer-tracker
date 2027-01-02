import { invoiceItemAmount, invoiceItems } from './invoiceItems'
import { roundDecimal } from './money'
import { billingStages, calculateQuotation, invoiceStages, type Quotation } from './quotation'
import type { Invoice, MinorUnits, Project } from './types'

/** The project's own fee, as against the additional work agreed later, which goes by its quotation's id. */
export const PROJECT_FEE = 'fee'

/** Something a project can be invoiced for on its own. `price` is empty when no fee was agreed. */
export interface ProjectPart { id: string; name: string; price: MinorUnits | null; left: MinorUnits | null }

type BilledInvoice = { invoice: Invoice; calculation: { service_subtotal: number | null } }
type Share = { part_id: string; amount: MinorUnits; stage_keys: string[] }

/** Shares one amount between parts: first to the payment stages it names, then to what is left of each part in turn. Anything above that is the project's. */
export function splitAcrossParts(amount: MinorUnits, keys: readonly string[], parts: readonly ProjectPart[], quotations: readonly Quotation[]): Share[] {
  const shares = new Map<string, Share>(), ids = new Set(parts.map(part => part.id)), first = parts[0]?.id ?? PROJECT_FEE
  let rest = amount
  const give = (id: string, value: number, key?: string) => {
    const share = shares.get(id) ?? { part_id: id, amount: 0, stage_keys: [] }
    share.amount += value
    if (key) share.stage_keys.push(key)
    shares.set(id, share)
    rest -= value
  }
  for (const stage of billingStages(quotations, [])) if (keys.includes(stage.key)) {
    give(stage.quotation.kind === 'additional' && ids.has(stage.quotation.id) ? stage.quotation.id : first, Math.min(rest, stage.amount), stage.key)
  }
  for (const part of parts) if (rest > 0 && part.left != null) {
    const value = Math.min(rest, Math.max(0, part.left - (shares.get(part.id)?.amount ?? 0)))
    if (value) give(part.id, value)
  }
  if (rest > 0) give(first, rest)
  return parts.flatMap(part => shares.get(part.id) ?? [])
}

/** The project's fee and each approved additional work, with what the invoices have not billed yet. */
export function projectParts(project: Pick<Project, 'id' | 'name' | 'contract_currency'>, expected: MinorUnits | null, quotations: readonly Quotation[], invoices: readonly BilledInvoice[]): ProjectPart[] {
  const extras = quotations.filter(item => item.kind === 'additional' && item.status === 'Approved' && item.currency === project.contract_currency)
    .map(item => ({ id: item.id, name: item.items.map(line => line.description).join(', ') || 'Additional Work', price: calculateQuotation(item).total, day: item.approved_on ?? '', code: item.code }))
    .filter(item => item.price > 0).sort((a, b) => a.day.localeCompare(b.day) || a.code.localeCompare(b.code))
  const fee = expected == null ? null : Math.max(0, expected - extras.reduce((sum, item) => sum + item.price, 0))
  const parts: ProjectPart[] = [...(fee === 0 && extras.length ? [] : [{ id: PROJECT_FEE, name: project.name, price: fee, left: fee }]),
    ...extras.map(({ id, name, price }) => ({ id, name, price, left: price }))]
  const bill = (id: string, amount: number) => {
    const part = parts.find(item => item.id === id) ?? parts[0]
    if (part?.left != null) part.left = Math.max(0, part.left - amount)
  }
  // Lines that say what they bill count first. Older ones hold the whole project in one figure, which is shared out after.
  const whole: [number, string[]][] = []
  for (const { invoice, calculation } of invoices) {
    if (invoice.currency !== project.contract_currency) continue
    const lines = invoiceItems(invoice), inLines = new Set(lines.flatMap(item => item.stage_keys ?? []))
    for (const item of lines) if (item.project_id === project.id) {
      if (item.part_id) bill(item.part_id, invoiceItemAmount(item))
      else whole.push([invoiceItemAmount(item), [...item.stage_keys ?? []]])
    }
    if (invoice.project_id !== project.id || (invoice.service_ids.length && calculation.service_subtotal == null)) continue
    whole.push([invoice.billed_amount - (calculation.service_subtotal ?? 0) - (invoice.reimbursement_amount ?? 0), invoiceStages(invoice).filter(key => !inLines.has(key))])
  }
  for (const [amount, keys] of whole) for (const share of splitAcrossParts(amount, keys, parts, quotations)) bill(share.part_id, share.amount)
  return parts
}

/** An amount as a percentage of the part's price, to two decimal places. */
export const partPct = (amount: MinorUnits, price: MinorUnits | null) => price ? roundDecimal(amount * 100 / price, 2) : null
export const partAmount = (pct: number, price: MinorUnits) => roundDecimal(price * pct / 100)

/** The payment stages an amount pays for: the next ones in order, else the one stage of exactly that size. None when it fits neither. */
export function stagesFor<S extends { amount: number }>(amount: number, stages: readonly S[]): S[] {
  let sum = 0;
  for (let index = 0; index < stages.length && sum < amount; index++) {
    sum += stages[index]!.amount;
    if (sum === amount) return stages.slice(0, index + 1);
  }
  const one = amount > 0 && stages.find(stage => stage.amount === amount);
  return one ? [one] : [];
}
