import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { CreateServiceTimeLogInput, ServiceTimeLogRow } from '../types'
import { queryAll, queryOne, requireFound, softDeleteById } from './base'

export function createServiceTimeLogsRepository(db: DbClient) {
  function list(): ServiceTimeLogRow[] {
    return queryAll<ServiceTimeLogRow>(
      db,
      'SELECT * FROM service_time_logs WHERE deleted_at IS NULL ORDER BY work_date DESC, created_at DESC',
    )
  }

  function listByService(serviceId: string): ServiceTimeLogRow[] {
    return queryAll<ServiceTimeLogRow>(
      db,
      'SELECT * FROM service_time_logs WHERE service_id = ? AND deleted_at IS NULL ORDER BY work_date DESC, created_at DESC',
      [serviceId],
    )
  }

  function getById(id: string): ServiceTimeLogRow | null {
    return queryOne<ServiceTimeLogRow>(
      db,
      'SELECT * FROM service_time_logs WHERE id = ? AND deleted_at IS NULL',
      [id],
    )
  }

  function create(input: CreateServiceTimeLogInput): ServiceTimeLogRow {
    if (!Number.isFinite(input.hours) || input.hours <= 0) {
      throw new Error('Logged hours must be greater than zero.')
    }
    const id = uuidV7()
    const now = nowIsoUtc()
    db.execute(
      `INSERT INTO service_time_logs (
        id, service_id, work_date, hours, description, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      [id, input.service_id, input.work_date, input.hours, input.description ?? null, now, now],
    )
    return requireFound(getById(id), 'ServiceTimeLog', id)
  }

  function update(id: string, patch: Partial<CreateServiceTimeLogInput>): ServiceTimeLogRow {
    const existing = requireFound(getById(id), 'ServiceTimeLog', id)
    const hours = patch.hours ?? existing.hours
    if (!Number.isFinite(hours) || hours <= 0) {
      throw new Error('Logged hours must be greater than zero.')
    }
    const now = nowIsoUtc()
    db.execute(
      `UPDATE service_time_logs SET
        service_id = ?,
        work_date = ?,
        hours = ?,
        description = ?,
        updated_at = ?
      WHERE id = ? AND deleted_at IS NULL`,
      [
        patch.service_id ?? existing.service_id,
        patch.work_date ?? existing.work_date,
        hours,
        patch.description !== undefined ? patch.description : existing.description,
        now,
        id,
      ],
    )
    return requireFound(getById(id), 'ServiceTimeLog', id)
  }

  function softDelete(id: string): boolean {
    return softDeleteById(db, 'service_time_logs', id)
  }

  return { list, listByService, getById, create, update, softDelete }
}
