import { calculateProject, calculateQuotation, canQuote, invoiceItems, invoiceStages, projectLineShare, validLineDiscount, type Currency, type Invoice, type ProjectStatus, type Quotation, type QuotationItem, type QuotationStage, type QuotationStep } from '../../domain/index'
import type { DbClient, DbExecutor } from '../db'
import { nextCode, nowIsoUtc, uuidV7 } from '../ids'
import type { CreateQuotationInput, ProjectRow, QuotationInput, QuotationRow } from '../types'
import { hasProjectInvoice, isDay, queryAll, queryOne, requireFound, softDeleteById } from './base'

type DbRow = Omit<QuotationRow, 'items' | 'timeline' | 'stages'> & { items: string; timeline: string; stages: string }

function parsed<T>(text: string): T[] {
  try { const value: unknown = JSON.parse(text); return Array.isArray(value) ? value as T[] : [] } catch { return [] }
}
const hydrate = (row: DbRow): QuotationRow => ({
  ...row, items: parsed<QuotationItem>(row.items), timeline: parsed<QuotationStep>(row.timeline), stages: parsed<QuotationStage>(row.stages),
})
const read = (db: DbExecutor, where = '', params: string[] = []) =>
  queryAll<DbRow>(db, `SELECT * FROM quotations WHERE deleted_at IS NULL ${where} ORDER BY quote_date DESC, code DESC`, params).map(hydrate)
const readOne = (db: DbExecutor, id: string) => requireFound(read(db, 'AND id = ?', [id])[0] ?? null, 'Quotation', id)

/** Drops empty lines, trims, and refuses anything that would print or add up wrongly. */
function checked(input: QuotationInput) {
  const text = (value?: string | null) => value?.trim() || null
  const items = input.items.map(item => ({ id: item.id || uuidV7(), description: item.description.trim(), quantity: item.quantity, unit: item.unit.trim(), rate: item.rate, discount_pct: item.discount_pct }))
    .filter(item => item.description || item.rate)
  if (!items.length) throw new Error('Add at least one item.')
  for (const item of items) {
    if (!item.description) throw new Error('Every item needs a description.')
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) throw new Error(`Enter a valid quantity for ${item.description}.`)
    if (!Number.isSafeInteger(item.rate) || item.rate < 0) throw new Error(`Enter a valid rate for ${item.description}.`)
    if (!validLineDiscount(item.discount_pct)) throw new Error(`Enter a discount between 0% and 100% for ${item.description}, with up to two decimal places.`)
  }
  const discount = input.discount ?? 0, tax_pct = input.tax_pct || null
  if (!Number.isSafeInteger(discount) || discount < 0) throw new Error('Enter a valid discount.')
  if (tax_pct != null && (!Number.isFinite(tax_pct) || tax_pct < 0 || tax_pct > 100)) throw new Error('Enter a tax rate between 0 and 100%.')
  const { subtotal, total } = calculateQuotation({ items, discount, tax_pct })
  if (!Number.isSafeInteger(total)) throw new Error('The total is too large.')
  if (discount > subtotal) throw new Error('The discount is more than the items.')
  if (input.kind === 'original' && total <= 0) throw new Error('Enter a price for the quotation.')

  const stages = (input.stages ?? []).map(stage => ({ id: stage.id || uuidV7(), label: stage.label.trim(), pct: stage.pct })).filter(stage => stage.label || stage.pct)
  if (stages.some(stage => !stage.label || !Number.isFinite(stage.pct) || stage.pct <= 0)) throw new Error('Every payment stage needs a name and a percentage.')
  if (stages.length && Math.abs(stages.reduce((sum, stage) => sum + stage.pct, 0) - 100) > 0.001) throw new Error('The payment stages must add up to 100%.')
  const timeline = (input.timeline ?? []).map(step => ({ id: step.id || uuidV7(), label: step.label.trim(), days: step.days })).filter(step => step.label || step.days)
  if (timeline.some(step => !step.label || !Number.isSafeInteger(step.days) || step.days < 0)) throw new Error('Every delivery step needs a name and whole days.')
  // The steps say how long it takes, so the two can never disagree.
  const delivery_days = timeline.length ? timeline.reduce((sum, step) => sum + step.days, 0) : input.delivery_days ?? null
  if (delivery_days != null && (!Number.isSafeInteger(delivery_days) || delivery_days < 0 || delivery_days > 3650)) throw new Error('Enter the delivery time in whole days.')
  if (!isDay(input.quote_date)) throw new Error('Enter a valid quotation date.')
  if (input.valid_until && (!isDay(input.valid_until) || input.valid_until < input.quote_date)) throw new Error('The validity must be on or after the quotation date.')
  return {
    kind: input.kind, quote_date: input.quote_date, valid_until: input.valid_until || null, currency: input.currency, items, discount,
    tax_label: tax_pct == null ? null : text(input.tax_label) ?? 'Tax', tax_pct, scope: text(input.scope), exclusions: text(input.exclusions), terms: text(input.terms),
    delivery_days, timeline, stages,
  }
}

export function createQuotationsRepository(db: DbClient) {
  const list = (): QuotationRow[] => read(db)
  const listByProject = (projectId: string): QuotationRow[] => read(db, 'AND project_id = ?', [projectId])
  const getById = (id: string): QuotationRow | null => read(db, 'AND id = ?', [id])[0] ?? null

  const projectOf = (tx: DbExecutor, id: string) => requireFound(queryOne<ProjectRow>(tx, 'SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', [id]), 'Project', id)
  const isOpen = (quotation: Quotation) => quotation.status === 'Draft' || quotation.status === 'Sent'
  const save = (tx: DbExecutor, table: 'quotations' | 'projects', id: string, set: Record<string, string | number | null>) => {
    const columns = Object.keys(set)
    tx.execute(`UPDATE ${table} SET ${columns.map(column => `${column} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [...Object.values(set), nowIsoUtc(), id])
  }
  const others = (tx: DbExecutor, quotation: Quotation, ...statuses: string[]) => read(tx, 'AND project_id = ? AND id <> ?', [quotation.project_id, quotation.id]).filter(item => statuses.includes(item.status))
  /** Only the first quotation decides whether the project goes ahead. Additional work never changes its status. */
  const moveProject = (tx: DbExecutor, quotation: Quotation, from: readonly ProjectStatus[], to: ProjectStatus) => {
    if (quotation.kind === 'original' && from.includes(projectOf(tx, quotation.project_id).status)) save(tx, 'projects', quotation.project_id, { status: to })
  }
  function checkProject(tx: DbExecutor, projectId: string, kind: Quotation['kind'], currency: Currency, id?: string) {
    const project = projectOf(tx, projectId)
    if (kind === 'original' && read(tx, "AND project_id = ? AND kind = 'original' AND status = 'Approved'", [projectId]).some(item => item.id !== id)) throw new Error('This project already has an approved quotation. Add Additional Work instead.')
    if (project.contract_currency && project.contract_currency !== currency &&
        (kind === 'additional' || hasProjectInvoice(tx, projectId))) throw new Error(`This project is in ${project.contract_currency}.`)
    return project
  }

  /** The same database, inside the transaction already open. */
  const joined = (tx: DbExecutor): DbClient => ({ ...db, execute: tx.execute, executeAsync: tx.executeAsync, transaction: run => run(tx) })

  async function create(input: CreateQuotationInput): Promise<QuotationRow> {
    return db.transaction(async tx => {
      const values = checked(input), id = uuidV7(), now = nowIsoUtc(), { project_id } = input
      const project = checkProject(tx, project_id, values.kind, values.currency), earlier = read(tx, 'AND project_id = ?', [project_id])
      if (values.kind === 'original' && !canQuote(project.status, earlier, hasProjectInvoice(tx, project_id))) throw new Error('This project is already being invoiced. Add Additional Work instead.')
      // A project has one open offer at a time: a new price means the last one was not taken.
      for (const old of earlier) if (isOpen(old) && (values.kind === 'original' ? old.kind === 'original' : old.id === input.replaces)) save(tx, 'quotations', old.id, { status: 'Declined' })
      const row = { id, code: nextCode(tx, 'quotations', 'QUO-', 4), project_id, status: 'Draft', ...values,
        items: JSON.stringify(values.items), timeline: JSON.stringify(values.timeline), stages: JSON.stringify(values.stages), created_at: now, updated_at: now }
      tx.execute(`INSERT INTO quotations (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, Object.values(row))
      return readOne(tx, id)
    })
  }

  /** The customer already holds a sent one, so only a draft changes. Another price is a new quotation that replaces it. */
  async function update(id: string, input: QuotationInput): Promise<QuotationRow> {
    return db.transaction(async tx => {
      const existing = readOne(tx, id)
      if (existing.status === 'Approved') throw new Error('An approved quotation cannot be changed. Add Additional Work instead.')
      if (existing.status !== 'Draft') throw new Error('This quotation was already sent. Revise it instead.')
      const values = checked(input)
      checkProject(tx, existing.project_id, values.kind, values.currency, id)
      save(tx, 'quotations', id, { ...values, items: JSON.stringify(values.items), timeline: JSON.stringify(values.timeline), stages: JSON.stringify(values.stages) })
      return readOne(tx, id)
    })
  }

  /** Sharing the PDF calls this. Sharing it again, or a confirmed one, changes nothing. A project not started yet takes the price just offered. */
  async function markSent(id: string, day: string): Promise<QuotationRow> {
    return db.transaction(async tx => {
      const quotation = readOne(tx, id)
      if (quotation.status !== 'Draft') return quotation
      save(tx, 'quotations', id, { status: 'Sent', sent_on: day })
      moveProject(tx, quotation, ['In Discussion', 'Rejected'], 'Quotation Sent')
      if (quotation.kind === 'original' && projectOf(tx, quotation.project_id).status === 'Quotation Sent' && !hasProjectInvoice(tx, quotation.project_id)) save(tx, 'projects', quotation.project_id, { fixed_fee: calculateQuotation(quotation).total, contract_currency: quotation.currency })
      return readOne(tx, id)
    })
  }

  /** Takes back Sent or Declined. */
  async function reopen(id: string): Promise<QuotationRow> {
    return db.transaction(async tx => {
      const quotation = readOne(tx, id)
      if (quotation.status !== 'Sent' && quotation.status !== 'Declined') return quotation
      if (quotation.kind === 'original' && others(tx, quotation, 'Draft', 'Sent', 'Approved').some(item => item.kind === 'original')) throw new Error('This project has a newer quotation.')
      save(tx, 'quotations', id, { status: 'Draft', sent_on: null })
      moveProject(tx, quotation, ['Quotation Sent', 'Rejected'], 'In Discussion')
      return readOne(tx, id)
    })
  }

  async function decline(id: string): Promise<QuotationRow> {
    return db.transaction(async tx => {
      const quotation = readOne(tx, id)
      if (quotation.status === 'Approved') throw new Error('Undo the approval first.')
      save(tx, 'quotations', id, { status: 'Declined' })
      // Another offer for the same project may still be accepted.
      if (!others(tx, quotation, 'Draft', 'Sent').some(item => item.kind === 'original')) moveProject(tx, quotation, ['In Discussion', 'Quotation Sent'], 'Rejected')
      return readOne(tx, id)
    })
  }

  /** The project takes the agreed price: the original sets its fee, additional work is added to it. A draft can be approved without
   * being sent, which is how work agreed in person goes straight into the project. */
  async function approve(id: string, day: string): Promise<QuotationRow> {
    return db.transaction(async tx => {
      const quotation = readOne(tx, id)
      if (quotation.status === 'Approved') return quotation
      if (quotation.status === 'Declined') throw new Error('Move the quotation back to Draft first.')
      if (!isDay(day)) throw new Error('Enter a valid approval date.')
      const project = checkProject(tx, quotation.project_id, quotation.kind, quotation.currency, id), { total } = calculateQuotation(quotation)
      const extra = others(tx, quotation, 'Approved').reduce((sum, item) => sum + calculateQuotation(item).total, 0)
      const fee = quotation.kind === 'original' ? total + extra : (calculateProject(project, [], []).expected ?? 0) + total
      if (!Number.isSafeInteger(fee)) throw new Error('The project total is too large.')
      save(tx, 'quotations', id, { status: 'Approved', approved_on: day, fee_before: project.fixed_fee ?? null, status_before: project.status })
      save(tx, 'projects', project.id, { fixed_fee: fee, contract_currency: quotation.currency, status: 'In Progress' })
      return readOne(tx, id)
    })
  }

  /** Work already agreed goes straight into the project, with no quotation sent. */
  async function add(input: CreateQuotationInput, day: string): Promise<QuotationRow> {
    return db.transaction(async tx => {
      const inside = createQuotationsRepository(joined(tx))
      return inside.approve((await inside.create(input)).id, day)
    })
  }

  /** For an approval tapped by mistake. Once a stage is invoiced the agreement stands. */
  async function undoApproval(id: string): Promise<QuotationRow> {
    return db.transaction(async tx => {
      const quotation = readOne(tx, id)
      if (quotation.status !== 'Approved') return quotation
      if (queryAll<{ quote_stages: string }>(tx, 'SELECT quote_stages FROM invoices WHERE quote_stages IS NOT NULL AND deleted_at IS NULL')
        .some(invoice => invoiceStages(invoice).some(key => key.startsWith(id + ':')))) throw new Error('This quotation has invoices. Delete them first.')
      const approved = others(tx, quotation, 'Approved')
      if (queryAll<Pick<Invoice, 'line_items'>>(tx, 'SELECT line_items FROM invoices WHERE line_items IS NOT NULL AND deleted_at IS NULL')
        .some(invoice => invoiceItems(invoice).some(item => item.part_id === id))) throw new Error('This additional work is on an invoice. Delete the invoice first.')
      if (quotation.kind === 'original' && hasProjectInvoice(tx, quotation.project_id)) throw new Error('This project has invoices. Delete them first.')
      if (quotation.kind === 'original' && approved.length) throw new Error('Undo the approval of the additional work first.')
      const project = projectOf(tx, quotation.project_id), alone = !approved.length && quotation.fee_before == null
      const fee = alone || quotation.kind === 'original' ? quotation.fee_before : Math.max(0, (project.fixed_fee ?? 0) - calculateQuotation(quotation).total)
      const billed = queryAll<Pick<Invoice, 'line_items' | 'billed_amount' | 'project_id' | 'billed_service_amount' | 'reimbursement_amount'>>(tx,
        'SELECT line_items, billed_amount, project_id, billed_service_amount, reimbursement_amount FROM invoices WHERE currency = ? AND deleted_at IS NULL', [quotation.currency])
        .reduce((sum, invoice) => sum + (invoice.project_id === project.id
          ? invoice.billed_amount - (invoice.billed_service_amount ?? 0) - (invoice.reimbursement_amount ?? 0)
          : projectLineShare(invoice, project.id, invoice.billed_amount)), 0)
      if (billed > (fee ?? 0)) throw new Error('The current invoices already include this additional work.')
      save(tx, 'quotations', id, { status: quotation.sent_on ? 'Sent' : 'Draft', approved_on: null, fee_before: null, status_before: null })
      save(tx, 'projects', project.id, { fixed_fee: fee, ...(quotation.status_before && !approved.length ? { status: quotation.status_before } : {}) })
      return readOne(tx, id)
    })
  }

  function softDelete(id: string): boolean {
    if (getById(id)?.status === 'Approved') throw new Error('An approved quotation cannot be deleted.')
    return softDeleteById(db, 'quotations', id)
  }

  return { list, listByProject, getById, create, add, update, markSent, reopen, decline, approve, undoApproval, softDelete }
}
