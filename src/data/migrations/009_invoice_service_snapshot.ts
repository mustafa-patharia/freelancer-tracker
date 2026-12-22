import type { DbExecutor } from '../db'
import { calculateService } from '../../domain'
import type { Invoice, Service, ServiceTimeLog } from '../../domain'

/** Legacy amounts are reconstructed only when current records support the allocation.
 * Existing immutable payment credits are never modified. */
export function legacyServiceSubtotal(
  invoice: Pick<Invoice, 'project_id' | 'currency' | 'billed_amount' | 'reimbursement_amount'>,
  services: readonly Service[], logs: readonly ServiceTimeLog[],
): number | null {
  if (!services.length) return null
  if (invoice.project_id == null) return invoice.billed_amount
  let amount = 0
  for (const service of services) {
    const fee = calculateService(service, logs).amount
    if (service.currency !== invoice.currency || fee == null || !Number.isSafeInteger(fee) || fee < 0) return null
    amount += fee
  }
  return Number.isSafeInteger(amount) && amount <= invoice.billed_amount - (invoice.reimbursement_amount ?? 0) ? amount : null
}

export function applyMigration009(tx: DbExecutor) {
  tx.execute(`ALTER TABLE invoices ADD COLUMN billed_service_amount INTEGER
    CHECK(billed_service_amount IS NULL OR (typeof(billed_service_amount) = 'integer' AND billed_service_amount >= 0))`)
  const invoices = tx.execute<Invoice>('SELECT * FROM invoices WHERE deleted_at IS NULL').rows._array
  const logs = tx.execute<ServiceTimeLog>('SELECT * FROM service_time_logs WHERE deleted_at IS NULL').rows._array
  for (const invoice of invoices) {
    const services = tx.execute<Service>(`SELECT s.* FROM services s JOIN invoice_services l ON s.id=l.service_id
      WHERE l.invoice_id=? AND l.deleted_at IS NULL AND s.deleted_at IS NULL`, [invoice.id]).rows._array
    const amount = legacyServiceSubtotal(invoice, services, logs)
    if (amount != null) tx.execute('UPDATE invoices SET billed_service_amount=? WHERE id=?', [amount, invoice.id])
  }
}
