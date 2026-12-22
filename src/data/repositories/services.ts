import { calculateService, validateService } from '../../domain/index'
import type { DbClient, DbExecutor } from '../db'
import { nextCode, nowIsoUtc, uuidV7 } from '../ids'
import type { CreateServiceInput, ProjectRow, ServiceRow, ServiceTimeLogRow } from '../types'
import { queryAll, queryOne, requireFound, softDeleteById } from './base'

function checkServiceSave(
  executor: DbExecutor,
  service: ServiceRow,
  logs: readonly ServiceTimeLogRow[],
): void {
  let linkedCustomerId: string | null | undefined = undefined
  if (service.linked_project_id != null) {
    const project = queryOne<Pick<ProjectRow, 'id' | 'customer_id'>>(
      executor,
      'SELECT id, customer_id FROM projects WHERE id = ? AND deleted_at IS NULL',
      [service.linked_project_id],
    )
    if (!project) {
      throw new Error('Selected linked project does not exist.')
    }
    linkedCustomerId = project.customer_id
  }

  const errors = validateService(service, logs, linkedCustomerId).filter(
    (msg) =>
      msg !== 'Enter hours and an hourly rate, or a fixed fee.' &&
      msg !== 'Enter the excess hourly rate.',
  )
  if (errors.length > 0) {
    throw new Error(errors[0])
  }
}

export function createServicesRepository(db: DbClient) {
  function list(): ServiceRow[] {
    return queryAll<ServiceRow>(
      db,
      'SELECT * FROM services WHERE deleted_at IS NULL ORDER BY service_month DESC, code ASC',
    )
  }

  function getById(id: string): ServiceRow | null {
    return queryOne<ServiceRow>(
      db,
      'SELECT * FROM services WHERE id = ? AND deleted_at IS NULL',
      [id],
    )
  }

  function create(input: CreateServiceInput): ServiceRow {
    const id = uuidV7()
    const code = input.code ?? nextCode(db, 'services', 'SVC-', 4)
    const now = nowIsoUtc()
    const candidate: ServiceRow = {
      id,
      code,
      customer_id: input.customer_id,
      description: input.description.trim(),
      currency: input.currency,
      service_month: input.service_month,
      billing_period: input.billing_period,
      hours_reserved: input.hours_reserved ?? null,
      manual_billable_hours: input.manual_billable_hours ?? null,
      hourly_rate: input.hourly_rate ?? null,
      excess_hourly_rate: input.excess_hourly_rate ?? null,
      fixed_fee: input.fixed_fee ?? null,
      linked_project_id: input.linked_project_id ?? null,
      notes: input.notes ?? null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    }

    checkServiceSave(db, candidate, [])

    db.execute(
      `INSERT INTO services (
        id, code, customer_id, description, currency, service_month, billing_period,
        hours_reserved, manual_billable_hours, hourly_rate, excess_hourly_rate,
        fixed_fee, linked_project_id, notes, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        candidate.id,
        candidate.code,
        candidate.customer_id,
        candidate.description,
        candidate.currency,
        candidate.service_month,
        candidate.billing_period,
        candidate.hours_reserved,
        candidate.manual_billable_hours,
        candidate.hourly_rate,
        candidate.excess_hourly_rate,
        candidate.fixed_fee,
        candidate.linked_project_id,
        candidate.notes,
        candidate.created_at,
        candidate.updated_at,
      ],
    )
    return requireFound(getById(id), 'Service', id)
  }

  function update(id: string, patch: Partial<CreateServiceInput>): ServiceRow {
    const existing = requireFound(getById(id), 'Service', id)
    const now = nowIsoUtc()
    if ((patch.customer_id != null && patch.customer_id !== existing.customer_id || patch.currency != null && patch.currency !== existing.currency) &&
        queryOne(db, 'SELECT invoice_id FROM invoice_services WHERE service_id=? AND deleted_at IS NULL', [id])) {
      throw new Error('Cannot change the customer or currency of an invoiced service.')
    }
    const candidate: ServiceRow = {
      ...existing,
      customer_id: patch.customer_id ?? existing.customer_id,
      description:
        patch.description !== undefined ? patch.description.trim() : existing.description,
      currency: patch.currency ?? existing.currency,
      service_month: patch.service_month ?? existing.service_month,
      billing_period: patch.billing_period ?? existing.billing_period,
      hours_reserved:
        patch.hours_reserved !== undefined ? patch.hours_reserved : existing.hours_reserved,
      manual_billable_hours:
        patch.manual_billable_hours !== undefined
          ? patch.manual_billable_hours
          : existing.manual_billable_hours,
      hourly_rate: patch.hourly_rate !== undefined ? patch.hourly_rate : existing.hourly_rate,
      excess_hourly_rate:
        patch.excess_hourly_rate !== undefined
          ? patch.excess_hourly_rate
          : existing.excess_hourly_rate,
      fixed_fee: patch.fixed_fee !== undefined ? patch.fixed_fee : existing.fixed_fee,
      linked_project_id:
        patch.linked_project_id !== undefined
          ? patch.linked_project_id
          : existing.linked_project_id,
      notes: patch.notes !== undefined ? patch.notes : existing.notes,
      updated_at: now,
    }

    const logs = queryAll<ServiceTimeLogRow>(
      db,
      'SELECT * FROM service_time_logs WHERE service_id = ? AND deleted_at IS NULL',
      [id],
    )
    checkServiceSave(db, candidate, logs)

    db.execute(
      `UPDATE services SET
        customer_id = ?,
        description = ?,
        currency = ?,
        service_month = ?,
        billing_period = ?,
        hours_reserved = ?,
        manual_billable_hours = ?,
        hourly_rate = ?,
        excess_hourly_rate = ?,
        fixed_fee = ?,
        linked_project_id = ?,
        notes = ?,
        updated_at = ?
      WHERE id = ? AND deleted_at IS NULL`,
      [
        candidate.customer_id,
        candidate.description,
        candidate.currency,
        candidate.service_month,
        candidate.billing_period,
        candidate.hours_reserved,
        candidate.manual_billable_hours,
        candidate.hourly_rate,
        candidate.excess_hourly_rate,
        candidate.fixed_fee,
        candidate.linked_project_id,
        candidate.notes,
        candidate.updated_at,
        id,
      ],
    )
    return requireFound(getById(id), 'Service', id)
  }

  function validate(id: string): string[] {
    const service = requireFound(getById(id), 'Service', id)
    const logs = queryAll<ServiceTimeLogRow>(
      db,
      'SELECT * FROM service_time_logs WHERE service_id = ? AND deleted_at IS NULL',
      [id],
    )
    const linkedCustomerId =
      service.linked_project_id == null
        ? null
        : queryOne<Pick<ProjectRow, 'customer_id'>>(
            db,
            'SELECT customer_id FROM projects WHERE id = ? AND deleted_at IS NULL',
            [service.linked_project_id],
          )?.customer_id ?? null
    return validateService(service, logs, linkedCustomerId)
  }

  function calculate(id: string) {
    const service = requireFound(getById(id), 'Service', id)
    const logs = queryAll<ServiceTimeLogRow>(
      db,
      'SELECT * FROM service_time_logs WHERE service_id = ? AND deleted_at IS NULL',
      [id],
    )
    return calculateService(service, logs)
  }

  function softDelete(id: string): boolean {
    return softDeleteById(db, 'services', id, [['invoice_services', 'service_id'], ['service_time_logs', 'service_id']], 'Cannot delete a service with an invoice or time logs.')
  }

  return { list, getById, create, update, validate, calculate, softDelete }
}
