import { billingStages, PROJECT_FEE, calculateService, invoiceItemAmount, invoiceItems, invoiceItemsTotal, invoiceStages, invoiceTaxValues, shortPayPrompt, validLineDiscount, validateInvoiceCurrency, validateInvoiceLinks, type InvoiceItem } from '../../domain/index'
import type { DbClient, DbExecutor } from '../db'
import { nextCode, nowIsoUtc, uuidV7 } from '../ids'
import type { BankAccountRow, CreateInvoiceInput, InvoiceRow, InvoiceTaxInput, PaymentRow, ProjectRow, ServiceRow, ServiceTimeLogRow } from '../types'
import { attachReimbursements, selectReimbursements } from './expenseItems'
import { queryAll, queryOne, requireFound } from './base'
import { createQuotationsRepository } from './quotations'
import { verifySalesOrder } from './commerce'

type InvoiceDbRow = Omit<InvoiceRow, 'service_ids'>

function loadServiceIdsByInvoice(executor: DbExecutor): Map<string, string[]> {
  const links = queryAll<{ invoice_id: string; service_id: string }>(
    executor,
    'SELECT invoice_id, service_id FROM invoice_services WHERE deleted_at IS NULL ORDER BY created_at ASC',
  )
  const map = new Map<string, string[]>()
  for (const link of links) {
    const list = map.get(link.invoice_id) ?? []
    list.push(link.service_id)
    map.set(link.invoice_id, list)
  }
  return map
}

function hydrateInvoice(
  row: InvoiceDbRow,
  serviceIdsMap: Map<string, string[]>,
): InvoiceRow {
  return {
    ...row,
    service_ids: serviceIdsMap.get(row.id) ?? [],
  }
}

function listInvoicesWithExecutor(executor: DbExecutor): InvoiceRow[] {
  const rows = queryAll<InvoiceDbRow>(
    executor,
    'SELECT * FROM invoices WHERE deleted_at IS NULL ORDER BY invoice_date DESC, code DESC',
  )
  const map = loadServiceIdsByInvoice(executor)
  return rows.map((row) => hydrateInvoice(row, map))
}

function getInvoiceWithExecutor(executor: DbExecutor, id: string): InvoiceRow | null {
  const row = queryOne<InvoiceDbRow>(
    executor,
    'SELECT * FROM invoices WHERE id = ? AND deleted_at IS NULL',
    [id],
  )
  if (!row) return null
  const links = queryAll<{ service_id: string }>(
    executor,
    'SELECT service_id FROM invoice_services WHERE invoice_id = ? AND deleted_at IS NULL ORDER BY created_at ASC',
    [id],
  )
  return { ...row, service_ids: links.map((l) => l.service_id) }
}

function validateLinks(
  executor: DbExecutor,
  candidate: Pick<InvoiceRow, 'id' | 'customer_id' | 'project_id' | 'service_ids' | 'currency' | 'alt_currency' | 'alt_amount' | 'pay_to_bank_id'> & { items: readonly InvoiceItem[] },
): void {
  const project =
    candidate.project_id == null
      ? null
      : queryOne<Pick<ProjectRow, 'id' | 'customer_id' | 'contract_currency'>>(
          executor,
          'SELECT id, customer_id, contract_currency FROM projects WHERE id = ? AND deleted_at IS NULL',
          [candidate.project_id],
        )

  const uniqueServiceIds = [...new Set(candidate.service_ids)]
  const services =
    uniqueServiceIds.length === 0
      ? []
      : queryAll<Pick<ServiceRow, 'id' | 'customer_id' | 'currency'>>(
          executor,
          `SELECT id, customer_id, currency FROM services WHERE deleted_at IS NULL AND id IN (${uniqueServiceIds.map(() => '?').join(',')})`,
          uniqueServiceIds,
        )
  const bank = queryOne<Pick<BankAccountRow, 'currency'>>(
    executor, 'SELECT currency FROM bank_accounts WHERE id = ? AND deleted_at IS NULL', [candidate.pay_to_bank_id],
  )

  const existingInvoices = listInvoicesWithExecutor(executor)
  const errors = [
    ...validateInvoiceLinks(candidate, project, services, existingInvoices),
    ...validateInvoiceCurrency(candidate, project?.contract_currency ?? null, services.map(service => service.currency), bank?.currency ?? null),
  ]
  if (errors.length > 0) {
    throw new Error(errors[0])
  }
  const projects = [...new Set(candidate.items.flatMap(item => item.project_id ? [item.project_id] : []))]
  if (candidate.project_id && projects.length) throw new Error('Link projects through the invoice items.')
  for (const id of projects) {
    const linked = queryOne<Pick<ProjectRow, 'customer_id' | 'contract_currency'>>(executor,
      'SELECT customer_id, contract_currency FROM projects WHERE id = ? AND deleted_at IS NULL', [id])
    if (!linked || linked.customer_id !== candidate.customer_id) throw new Error('Every project must belong to the invoice customer.')
    if (linked.contract_currency && linked.contract_currency !== candidate.currency) throw new Error(`Every project on this invoice must be in ${candidate.currency}.`)
    if (!linked.contract_currency) executor.execute('UPDATE projects SET contract_currency = ?, updated_at = ? WHERE id = ? AND contract_currency IS NULL',
      [candidate.currency, nowIsoUtc(), id])
  }
}

function snapshotServiceFee(executor: DbExecutor, serviceIds: string[], projectId: string | null, billed: number, reimbursement: number) {
  if (!serviceIds.length) return null
  const placeholders = serviceIds.map(() => '?').join(',')
  const services = queryAll<ServiceRow>(executor, `SELECT * FROM services WHERE id IN (${placeholders}) AND deleted_at IS NULL`, serviceIds)
  const logs = queryAll<ServiceTimeLogRow>(executor, `SELECT * FROM service_time_logs WHERE service_id IN (${placeholders}) AND deleted_at IS NULL`, serviceIds)
  let subtotal = 0
  for (const service of services) {
    const amount = calculateService(service, logs).amount
    if (amount == null || !Number.isSafeInteger(amount) || amount < 0) throw new Error('Complete pricing on the selected services first.')
    subtotal += amount
  }
  if (projectId == null) return billed - reimbursement
  if (!Number.isSafeInteger(subtotal) || subtotal + reimbursement > billed) throw new Error('Invoice fee must cover the selected services and reimbursable expenses.')
  return subtotal
}

/** Checks the payment stages an invoice bills and returns what they come to. Each stage goes on one invoice. */
function quotedStages(db: DbClient, tx: DbExecutor, keys: readonly string[], invoiceId: string, projectId: string | null, currency: string) {
  if (!keys.length) return 0
  if (!projectId) throw new Error('Payment stages need their project.')
  const stages = billingStages(createQuotationsRepository({ ...db, execute: tx.execute, executeAsync: tx.executeAsync }).listByProject(projectId), listInvoicesWithExecutor(tx).filter(invoice => invoice.id !== invoiceId))
  let total = 0
  for (const key of new Set(keys)) {
    const stage = stages.find(item => item.key === key)
    if (!stage || stage.quotation.currency !== currency) throw new Error('A payment stage is not part of an approved quotation of this project.')
    if (stage.invoice_id) throw new Error(`${stage.label} is already on an invoice.`)
    total += stage.amount
  }
  return total
}
const stagesText = (keys: readonly string[]) => keys.length ? JSON.stringify([...new Set(keys)]) : null

function normalizeItems(items: readonly InvoiceItem[]) {
  const services = new Set<string>(), parts = new Set<string>()
  return items.map(item => {
    const { pricing, quantity, rate, discount_pct, project_id, service_id, stage_keys, part_id, pct } = item
    const description = item.description.trim()
    if (!description) throw new Error('Enter a description for each invoice item.')
    if (pricing !== 'fixed' && pricing !== 'hourly') throw new Error('Choose fixed or hourly pricing.')
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error(pricing === 'hourly' ? 'Enter positive hours.' : 'Enter a positive quantity.')
    if (!validLineDiscount(discount_pct)) throw new Error('Enter an item discount between 0% and 100%, with up to two decimal places.')
    if (!Number.isSafeInteger(rate) || rate < 0 || !Number.isSafeInteger(invoiceItemAmount(item))) throw new Error('Enter a valid rate.')
    if (service_id && (project_id || services.has(service_id))) throw new Error('Add each service once as its own invoice item.')
    if (service_id) services.add(service_id)
    if (stage_keys?.length && !project_id) throw new Error('Payment stages need their project.')
    if (part_id) {
      if (!project_id) throw new Error('Additional work needs its project.')
      if (parts.has(project_id + part_id)) throw new Error('Add each part of a project once.')
      parts.add(project_id + part_id)
    }
    if (pct !== undefined && (!Number.isFinite(pct) || pct <= 0)) throw new Error('Enter a percentage above 0.')
    return { description, pricing, quantity, rate, unit: pricing === 'hourly' ? 'hours' : item.unit.trim(), ...(discount_pct ? { discount_pct } : {}),
      ...(project_id ? { project_id } : {}), ...(service_id ? { service_id } : {}), ...(stage_keys?.length ? { stage_keys: [...new Set(stage_keys)] } : {}),
      ...(part_id ? { part_id, ...(pct ? { pct } : {}) } : {}) }
  })
}

function lineLinks(db: DbClient, tx: DbExecutor, items: readonly InvoiceItem[], invoiceId: string, currency: string, legacyStages: readonly string[]) {
  const stages = new Set(legacyStages)
  for (const item of items) {
    if (item.part_id && item.part_id !== PROJECT_FEE && !queryOne(tx,
      "SELECT id FROM quotations WHERE id = ? AND project_id = ? AND kind = 'additional' AND status = 'Approved' AND currency = ? AND deleted_at IS NULL", [item.part_id, item.project_id!, currency])) {
      throw new Error(`${item.description} is not approved additional work of this project.`)
    }
    if (!item.stage_keys?.length) continue
    if (item.stage_keys.some(key => stages.has(key))) throw new Error('Add each payment stage once.')
    if (quotedStages(db, tx, item.stage_keys, invoiceId, item.project_id ?? null, currency) > invoiceItemAmount(item)) {
      throw new Error('The project line must cover its selected payment stages.')
    }
    for (const key of item.stage_keys) stages.add(key)
  }
  return [...stages]
}

const projectLinks = (items: readonly InvoiceItem[], id?: string | null) => [
  ...(id ? [id] : []), ...items.flatMap(item => item.project_id ? [item.project_id] : []),
]

const pricedServices = (items: readonly InvoiceItem[]) => items.flatMap(item => item.service_id ? [item.service_id] : [])
const pricedServiceTotal = (items: readonly InvoiceItem[]) => invoiceItemsTotal(items.filter(item => item.service_id))

function feeBeforeItems(billed: number, items: readonly InvoiceItem[], reimbursement: number) {
  if (!Number.isSafeInteger(billed) || billed <= 0) throw new Error('Enter a positive integer invoice amount.')
  const fee = billed - invoiceItemsTotal(items)
  if (fee < reimbursement) throw new Error('Invoice amount must cover the items and selected reimbursable expenses.')
  return fee
}

/** A field left out keeps what is saved. */
const mergedTax = (saved: InvoiceRow, { due_date = saved.due_date, gst_rate = saved.gst_rate, hsn_sac = saved.hsn_sac, place_of_supply = saved.place_of_supply }: InvoiceTaxInput, day: string) =>
  invoiceTaxValues({ due_date, gst_rate, hsn_sac, place_of_supply }, day)

function validateMilestone(pct: number | null | undefined) {
  if (pct != null && (!Number.isFinite(pct) || pct < 0 || pct > 1)) throw new Error('Enter a milestone between 0 and 100%.')
}

export function createInvoicesRepository(db: DbClient) {
  function list(): InvoiceRow[] {
    return listInvoicesWithExecutor(db)
  }

  function getById(id: string): InvoiceRow | null {
    return getInvoiceWithExecutor(db, id)
  }

  async function create(input: CreateInvoiceInput): Promise<InvoiceRow> {
    return db.transaction(async (tx) => {
      const id = uuidV7()
      const code = input.code ?? nextCode(tx, 'invoices', 'INV-', 4)
      const now = nowIsoUtc()

      const tax = invoiceTaxValues(input, input.invoice_date)
      const altCurrency = input.alt_currency ?? null
      const altAmount = input.alt_amount ?? null
      const items = normalizeItems(input.items ?? [])
      const priced = pricedServices(items)
      const serviceIds = [...new Set([...(input.service_ids ?? []), ...priced])]
      const order = input.sales_order_id ?? null
      if (order) verifySalesOrder(tx, order, { ...input, id, project_id: input.project_id ?? null })
      validateLinks(tx, {
        id,
        customer_id: input.customer_id,
        project_id: input.project_id ?? null,
        service_ids: serviceIds,
        currency: input.currency,
        alt_currency: altCurrency,
        alt_amount: altAmount,
        pay_to_bank_id: input.pay_to_bank_id,
        items,
      })

      const reimbursement = selectReimbursements(tx, input.expense_ids ?? [], id, projectLinks(items, input.project_id), input.currency, input.expense_markup)
      const fee = feeBeforeItems(input.billed_amount, items, reimbursement.total)
      validateMilestone(input.invoice_pct)
      const legacyServiceFee = snapshotServiceFee(tx, serviceIds.filter(service => !priced.includes(service)), input.project_id ?? null, fee, reimbursement.total)
      const serviceFee = serviceIds.length ? (legacyServiceFee ?? 0) + pricedServiceTotal(items) : null
      const legacyStages = input.quote_stages ?? [], quoted = quotedStages(db, tx, legacyStages, id, input.project_id ?? null, input.currency)
      const stages = lineLinks(db, tx, items, id, input.currency, legacyStages)
      if (quoted + (legacyServiceFee ?? 0) + reimbursement.total > fee) throw new Error('The invoice must cover the selected payment stages.')
      tx.execute(
        `INSERT INTO invoices (
          id, code, invoice_date, currency, billed_amount, pay_to_bank_id,
          invoice_pct, bonus_received, alt_currency, alt_amount, customer_id, project_id,
          reimbursement_amount, billed_service_amount, quote_stages, line_items, sales_order_id, due_date, gst_rate, hsn_sac, place_of_supply, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          id,
          code,
          input.invoice_date,
          input.currency,
          input.billed_amount,
          input.pay_to_bank_id,
          input.invoice_pct ?? null,
          input.bonus_received ?? null,
          altCurrency,
          altAmount,
          input.customer_id,
          input.project_id ?? null,
          reimbursement.total,
          serviceFee,
          stagesText(stages),
          items.length ? JSON.stringify(items) : null,
          order,
          tax.due_date, tax.gst_rate, tax.hsn_sac, tax.place_of_supply,
          now,
          now,
        ],
      )

      for (const serviceId of serviceIds) {
        tx.execute(
          `INSERT INTO invoice_services (invoice_id, service_id, created_at, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, NULL)`,
          [id, serviceId, now, now],
        )
      }

      attachReimbursements(tx, id, reimbursement.selected)
      return requireFound(getInvoiceWithExecutor(tx, id), 'Invoice', id)
    })
  }

  async function update(
    id: string,
    patch: Partial<CreateInvoiceInput>,
  ): Promise<InvoiceRow> {
    return db.transaction(async (tx) => {
      const existing = requireFound(getInvoiceWithExecutor(tx, id), 'Invoice', id)
      if (queryOne(tx, 'SELECT id FROM payments WHERE invoice_id=? AND deleted_at IS NULL AND voided_at IS NULL AND reverses_payment_id IS NULL', [id])) throw new Error('Cannot edit an invoice with an active payment.')
      const tax = mergedTax(existing, patch, patch.invoice_date ?? existing.invoice_date)
      const customerId = patch.customer_id ?? existing.customer_id
      const projectId =
        patch.project_id !== undefined ? patch.project_id : existing.project_id
      const now = nowIsoUtc()
      const currency = patch.currency ?? existing.currency
      const altCurrency = patch.alt_currency !== undefined ? patch.alt_currency : existing.alt_currency
      const altAmount = patch.alt_amount !== undefined ? patch.alt_amount : existing.alt_amount
      const bankId = patch.pay_to_bank_id ?? existing.pay_to_bank_id
      const oldItems = invoiceItems(existing)
      const items = patch.items === undefined ? oldItems : normalizeItems(patch.items)
      const priced = pricedServices(items), previousPriced = pricedServices(oldItems)
      const serviceIds = [...new Set([...(patch.service_ids ?? existing.service_ids.filter(id => !previousPriced.includes(id))), ...priced])]
      const order = patch.sales_order_id !== undefined ? patch.sales_order_id : existing.sales_order_id ?? null
      if (order) verifySalesOrder(tx, order, { id, customer_id: customerId, project_id: projectId, currency })

      validateLinks(tx, {
        id,
        customer_id: customerId,
        project_id: projectId,
        service_ids: serviceIds,
        currency,
        alt_currency: altCurrency,
        alt_amount: altAmount,
        pay_to_bank_id: bankId,
        items,
      })

      const expenseIds = patch.expense_ids ?? queryAll<{id: string}>(tx, 'SELECT id FROM expense_items WHERE invoice_id=? AND deleted_at IS NULL', [id]).map(row => row.id)
      const reimbursement = selectReimbursements(tx, expenseIds, id, projectLinks(items, projectId), currency, patch.expense_markup)
      const billed = patch.billed_amount ?? (existing.billed_amount - invoiceItemsTotal(oldItems) + invoiceItemsTotal(items))
      const fee = feeBeforeItems(billed, items, reimbursement.total)
      validateMilestone(patch.invoice_pct !== undefined ? patch.invoice_pct : existing.invoice_pct)
      // Saving the same services again keeps the fee they were billed at, even if hours were logged since.
      const legacyIds = serviceIds.filter(service => !priced.includes(service))
      const previousLegacy = existing.service_ids.filter(service => !previousPriced.includes(service))
      const sameServices = legacyIds.length === previousLegacy.length && legacyIds.every(service => previousLegacy.includes(service))
      const legacyServiceFee = !sameServices || projectId !== existing.project_id || existing.billed_service_amount == null
        ? snapshotServiceFee(tx, legacyIds, projectId, fee, reimbursement.total)
        : !legacyIds.length ? null : projectId == null ? fee - reimbursement.total : existing.billed_service_amount - pricedServiceTotal(oldItems)
      const serviceFee = serviceIds.length ? (legacyServiceFee ?? 0) + pricedServiceTotal(items) : null
      if ((legacyServiceFee ?? 0) + reimbursement.total > fee) throw new Error('Invoice fee must cover the selected services and reimbursable expenses.')
      const previousLineStages = new Set(oldItems.flatMap(item => item.stage_keys ?? []))
      const legacyStages = patch.quote_stages ?? (projectId === existing.project_id ? invoiceStages(existing).filter(key => !previousLineStages.has(key)) : [])
      const stages = lineLinks(db, tx, items, id, currency, legacyStages)
      if (quotedStages(db, tx, legacyStages, id, projectId, currency) + (legacyServiceFee ?? 0) + reimbursement.total > fee) throw new Error('The invoice must cover the selected payment stages.')
      tx.execute(
        `UPDATE invoices SET
          invoice_date = ?,
          currency = ?,
          billed_amount = ?,
          pay_to_bank_id = ?,
          invoice_pct = ?,
          bonus_received = ?,
          alt_currency = ?,
          alt_amount = ?,
          customer_id = ?,
          project_id = ?,
          reimbursement_amount = ?,
          billed_service_amount = ?,
          quote_stages = ?,
          line_items = ?,
          sales_order_id = ?,
          due_date = ?, gst_rate = ?, hsn_sac = ?, place_of_supply = ?,
          updated_at = ?
        WHERE id = ? AND deleted_at IS NULL`,
        [
          patch.invoice_date ?? existing.invoice_date,
          currency,
          billed,
          bankId,
          patch.invoice_pct !== undefined ? patch.invoice_pct : existing.invoice_pct,
          patch.bonus_received !== undefined ? patch.bonus_received : existing.bonus_received,
          altCurrency,
          altAmount,
          customerId,
          projectId,
          reimbursement.total,
          serviceFee,
          stagesText(stages),
          items.length ? JSON.stringify(items) : null,
          order,
          tax.due_date, tax.gst_rate, tax.hsn_sac, tax.place_of_supply,
          now,
          id,
        ],
      )

      if (patch.service_ids !== undefined || serviceIds.length !== existing.service_ids.length || serviceIds.some(service => !existing.service_ids.includes(service))) {
        tx.execute(
          'UPDATE invoice_services SET deleted_at = ?, updated_at = ? WHERE invoice_id = ? AND deleted_at IS NULL',
          [now, now, id],
        )
        for (const serviceId of serviceIds) {
          tx.execute(
            `INSERT INTO invoice_services (invoice_id, service_id, created_at, updated_at, deleted_at)
             VALUES (?, ?, ?, ?, NULL)
             ON CONFLICT(invoice_id, service_id) DO UPDATE SET
               deleted_at = NULL,
               updated_at = excluded.updated_at`,
            [id, serviceId, now, now],
          )
        }
      }

      attachReimbursements(tx, id, reimbursement.selected)
      return requireFound(getInvoiceWithExecutor(tx, id), 'Invoice', id)
    })
  }

  /** The due date and GST details change no amount, so they can be filled in even after a payment. */
  async function setTax(id: string, patch: InvoiceTaxInput): Promise<InvoiceRow> {
    return db.transaction(async tx => {
      const existing = requireFound(getInvoiceWithExecutor(tx, id), 'Invoice', id), tax = mergedTax(existing, patch, existing.invoice_date)
      tx.execute('UPDATE invoices SET due_date = ?, gst_rate = ?, hsn_sac = ?, place_of_supply = ?, updated_at = ? WHERE id = ?',
        [tax.due_date, tax.gst_rate, tax.hsn_sac, tax.place_of_supply, nowIsoUtc(), id])
      return requireFound(getInvoiceWithExecutor(tx, id), 'Invoice', id)
    })
  }

  async function approveShortPay(invoiceId: string): Promise<InvoiceRow> {
    return db.transaction(async (tx) => {
      const invoice = requireFound(getInvoiceWithExecutor(tx, invoiceId), 'Invoice', invoiceId)
      const payments = queryAll<PaymentRow>(
        tx,
        `SELECT id, invoice_id, status, amount, currency, settled_invoice_ccy, bonus_amount, tds_amount, reverses_payment_id, voided_at FROM payments WHERE invoice_id = ? AND deleted_at IS NULL AND status = 'Received'
          AND voided_at IS NULL AND reverses_payment_id IS NULL AND settled_invoice_ccy > 0`,
        [invoiceId],
      )
      const prompt = shortPayPrompt(invoice, payments)
      if (payments.length === 0 || prompt == null) {
        throw new Error('Invoice has no received payment with an eligible shortfall.')
      }
      if (invoice.short_pay_approved_at != null && invoice.short_pay_amount === prompt.shortfall) return invoice

      const now = nowIsoUtc()
      tx.execute(
        'UPDATE invoices SET short_pay_approved_at = ?, short_pay_amount = ?, updated_at = ? WHERE id = ?',
        [now, prompt.shortfall, now, invoiceId],
      )
      return requireFound(getInvoiceWithExecutor(tx, invoiceId), 'Invoice', invoiceId)
    })
  }

  async function softDelete(id: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const existing = getInvoiceWithExecutor(tx, id)
      if (!existing) return false

      const activePayment = queryOne<{ id: string }>(
        tx,
        `SELECT id FROM payments
         WHERE invoice_id = ? AND deleted_at IS NULL AND reverses_payment_id IS NULL AND voided_at IS NULL
         LIMIT 1`,
        [id],
      )
      if (activePayment) {
        throw new Error('Cannot delete an invoice that has an active payment.')
      }

      const now = nowIsoUtc()
      tx.execute(
        'UPDATE invoice_services SET deleted_at = ?, updated_at = ? WHERE invoice_id = ? AND deleted_at IS NULL',
        [now, now, id],
      )
      attachReimbursements(tx, id, [])
      const res = tx.execute(
        'UPDATE invoices SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
        [now, now, id],
      )
      return (res.rowsAffected ?? 0) > 0
    })
  }

  return { list, getById, create, update, setTax, approveShortPay, softDelete }
}
