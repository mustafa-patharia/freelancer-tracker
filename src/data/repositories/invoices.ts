import { billingStages, calculateService, invoiceStages, shortPayPrompt, validateInvoiceCurrency, validateInvoiceLinks } from '../../domain/index'
import type { DbClient, DbExecutor } from '../db'
import { nextCode, nowIsoUtc, uuidV7 } from '../ids'
import type { BankAccountRow, CreateInvoiceInput, InvoiceRow, PaymentRow, ProjectRow, ServiceRow, ServiceTimeLogRow } from '../types'
import { attachReimbursements, selectReimbursements } from './expenseItems'
import { queryAll, queryOne, requireFound } from './base'
import { createQuotationsRepository } from './quotations'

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
  candidate: Pick<InvoiceRow, 'id' | 'customer_id' | 'project_id' | 'service_ids' | 'currency' | 'alt_currency' | 'alt_amount' | 'pay_to_bank_id'>,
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
      const serviceIds = [...new Set(input.service_ids ?? [])]
      const now = nowIsoUtc()

      const altCurrency = input.alt_currency ?? null
      const altAmount = input.alt_amount ?? null
      validateLinks(tx, {
        id,
        customer_id: input.customer_id,
        project_id: input.project_id ?? null,
        service_ids: serviceIds,
        currency: input.currency,
        alt_currency: altCurrency,
        alt_amount: altAmount,
        pay_to_bank_id: input.pay_to_bank_id,
      })

      if (!Number.isSafeInteger(input.billed_amount) || input.billed_amount <= 0) throw new Error('Enter a positive integer invoice amount.')
      const reimbursement = selectReimbursements(tx, input.expense_ids ?? [], id, input.project_id ?? null, input.currency, input.expense_markup)
      if (input.billed_amount < reimbursement.total) throw new Error('Invoice amount must cover selected reimbursable expenses.')
      validateMilestone(input.invoice_pct)
      const serviceFee = snapshotServiceFee(tx, serviceIds, input.project_id ?? null, input.billed_amount, reimbursement.total)
      const stages = input.quote_stages ?? [], quoted = quotedStages(db, tx, stages, id, input.project_id ?? null, input.currency)
      if (quoted + (serviceFee ?? 0) + reimbursement.total > input.billed_amount) throw new Error('The invoice must cover the selected payment stages.')
      tx.execute(
        `INSERT INTO invoices (
          id, code, invoice_date, currency, billed_amount, pay_to_bank_id,
          invoice_pct, bonus_received, alt_currency, alt_amount, customer_id, project_id,
          reimbursement_amount, billed_service_amount, quote_stages, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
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
      const serviceIds =
        patch.service_ids !== undefined
          ? [...new Set(patch.service_ids)]
          : [...existing.service_ids]
      const customerId = patch.customer_id ?? existing.customer_id
      const projectId =
        patch.project_id !== undefined ? patch.project_id : existing.project_id
      const now = nowIsoUtc()
      const currency = patch.currency ?? existing.currency
      const altCurrency = patch.alt_currency !== undefined ? patch.alt_currency : existing.alt_currency
      const altAmount = patch.alt_amount !== undefined ? patch.alt_amount : existing.alt_amount
      const bankId = patch.pay_to_bank_id ?? existing.pay_to_bank_id

      validateLinks(tx, {
        id,
        customer_id: customerId,
        project_id: projectId,
        service_ids: serviceIds,
        currency,
        alt_currency: altCurrency,
        alt_amount: altAmount,
        pay_to_bank_id: bankId,
      })

      const expenseIds = patch.expense_ids ?? queryAll<{id: string}>(tx, 'SELECT id FROM expense_items WHERE invoice_id=? AND deleted_at IS NULL', [id]).map(row => row.id)
      const reimbursement = selectReimbursements(tx, expenseIds, id, projectId, currency, patch.expense_markup)
      if (!Number.isSafeInteger(patch.billed_amount ?? existing.billed_amount) || (patch.billed_amount ?? existing.billed_amount) <= 0) throw new Error('Enter a positive integer invoice amount.')
      if ((patch.billed_amount ?? existing.billed_amount) < reimbursement.total) throw new Error('Invoice amount must cover selected reimbursable expenses.')
      validateMilestone(patch.invoice_pct !== undefined ? patch.invoice_pct : existing.invoice_pct)
      const billed = patch.billed_amount ?? existing.billed_amount
      // Saving the same services again keeps the fee they were billed at, even if hours were logged since.
      const sameServices = serviceIds.length === existing.service_ids.length && serviceIds.every(service => existing.service_ids.includes(service))
      const serviceFee = !sameServices || projectId !== existing.project_id || existing.billed_service_amount == null
        ? snapshotServiceFee(tx, serviceIds, projectId, billed, reimbursement.total)
        : projectId == null && serviceIds.length ? billed - reimbursement.total : existing.billed_service_amount
      if ((serviceFee ?? 0) + reimbursement.total > billed) throw new Error('Invoice fee must cover the selected services and reimbursable expenses.')
      const stages = patch.quote_stages ?? (projectId === existing.project_id ? invoiceStages(existing) : [])
      if (quotedStages(db, tx, stages, id, projectId, currency) + (serviceFee ?? 0) + reimbursement.total > billed) throw new Error('The invoice must cover the selected payment stages.')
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
          updated_at = ?
        WHERE id = ? AND deleted_at IS NULL`,
        [
          patch.invoice_date ?? existing.invoice_date,
          currency,
          patch.billed_amount ?? existing.billed_amount,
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
          now,
          id,
        ],
      )

      if (patch.service_ids !== undefined) {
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

  async function approveShortPay(invoiceId: string): Promise<InvoiceRow> {
    return db.transaction(async (tx) => {
      const invoice = requireFound(getInvoiceWithExecutor(tx, invoiceId), 'Invoice', invoiceId)
      const payments = queryAll<PaymentRow>(
        tx,
        `SELECT id, invoice_id, status, amount, currency, settled_invoice_ccy, reverses_payment_id, voided_at FROM payments WHERE invoice_id = ? AND deleted_at IS NULL AND status = 'Received'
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

  return { list, getById, create, update, approveShortPay, softDelete }
}
