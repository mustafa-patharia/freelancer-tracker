import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { CreateProjectInput, ProjectRow } from '../types'
import { hasProjectInvoice, queryAll, queryOne, requireFound, softDeleteById } from './base'

// planning_rates stays in the table from the conversion days; nothing reads it now.
const COLUMNS = `id, start_date, name, status, customer_id, category_id, agreed_hours, rate_per_hour,
  fixed_fee, contract_currency, created_at, updated_at, deleted_at`

function validatePrice(fee: number | null | undefined, hours: number | null | undefined, rate: number | null | undefined) {
  if (fee != null && (!Number.isSafeInteger(fee) || fee < 0)) throw new Error('Enter a valid fixed project fee.')
  if (hours != null && (!Number.isFinite(hours) || hours < 0)) throw new Error('Enter valid agreed hours.')
  if (rate != null && (!Number.isSafeInteger(rate) || rate < 0)) throw new Error('Enter a valid hourly rate.')
}

export function createProjectsRepository(db: DbClient) {
  function list(): ProjectRow[] {
    return queryAll<ProjectRow>(
      db,
      `SELECT ${COLUMNS} FROM projects WHERE deleted_at IS NULL ORDER BY start_date DESC, name ASC`,
    )
  }

  function getById(id: string): ProjectRow | null {
    return queryOne<ProjectRow>(
      db,
      `SELECT ${COLUMNS} FROM projects WHERE id = ? AND deleted_at IS NULL`,
      [id],
    )
  }

  function create(input: CreateProjectInput): ProjectRow {
    const name = input.name.trim()
    if (!name) throw new Error('Project name is required.')
    validatePrice(input.fixed_fee, input.agreed_hours, input.rate_per_hour)
    const id = uuidV7()
    const now = nowIsoUtc()

    db.execute(
      `INSERT INTO projects (
        id, start_date, name, status, customer_id, category_id,
        agreed_hours, rate_per_hour, fixed_fee, contract_currency,
        created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        id,
        input.start_date ?? null,
        name,
        input.status,
        input.customer_id,
        input.category_id ?? null,
        input.agreed_hours ?? null,
        input.rate_per_hour ?? null,
        input.fixed_fee ?? null,
        input.contract_currency ?? null,
        now,
        now,
      ],
    )
    return requireFound(getById(id), 'Project', id)
  }

  function update(id: string, patch: Partial<CreateProjectInput>): ProjectRow {
    const existing = requireFound(getById(id), 'Project', id)
    const name = patch.name !== undefined ? patch.name.trim() : existing.name
    if (!name) throw new Error('Project name is required.')
    const now = nowIsoUtc()
    const fee = patch.fixed_fee !== undefined ? patch.fixed_fee : existing.fixed_fee
    validatePrice(fee, patch.agreed_hours !== undefined ? patch.agreed_hours : existing.agreed_hours,
      patch.rate_per_hour !== undefined ? patch.rate_per_hour : existing.rate_per_hour)

    if (patch.customer_id != null && patch.customer_id !== existing.customer_id) {
      const links = queryOne(db, `SELECT id FROM services WHERE linked_project_id = ? AND deleted_at IS NULL
        UNION ALL SELECT id FROM quotations WHERE project_id = ? AND deleted_at IS NULL AND status <> 'Draft' LIMIT 1`, [id, id])
      if (links || hasProjectInvoice(db, id)) throw new Error('Change the linked quotations, services and invoices before changing this project’s customer.')
    }
    const currency = patch.contract_currency !== undefined ? patch.contract_currency : existing.contract_currency
    if ((currency !== existing.contract_currency || (fee ?? null) !== (existing.fixed_fee ?? null)) &&
        queryOne(db, "SELECT id FROM quotations WHERE project_id = ? AND status = 'Approved' AND deleted_at IS NULL", [id])) {
      throw new Error('The fee comes from the approved quotation. Add Additional Work to change it.')
    }
    if (currency !== existing.contract_currency &&
        (hasProjectInvoice(db, id) || queryOne(db, 'SELECT id FROM expense_items WHERE project_id = ? AND deleted_at IS NULL', [id]))) {
      // Invoices are billed in the project currency, so it is fixed once one exists.
      throw new Error(`This project already has invoices in ${existing.contract_currency}.`)
    }

    db.execute(
      `UPDATE projects SET
        start_date = ?,
        name = ?,
        status = ?,
        customer_id = ?,
        category_id = ?,
        agreed_hours = ?,
        rate_per_hour = ?,
        fixed_fee = ?,
        contract_currency = ?,
        updated_at = ?
      WHERE id = ? AND deleted_at IS NULL`,
      [
        patch.start_date !== undefined ? patch.start_date : existing.start_date,
        name,
        patch.status ?? existing.status,
        patch.customer_id ?? existing.customer_id,
        patch.category_id !== undefined ? patch.category_id : existing.category_id,
        patch.agreed_hours !== undefined ? patch.agreed_hours : existing.agreed_hours,
        patch.rate_per_hour !== undefined ? patch.rate_per_hour : existing.rate_per_hour,
        fee ?? null,
        currency,
        now,
        id,
      ],
    )
    return requireFound(getById(id), 'Project', id)
  }

  function softDelete(id: string): boolean {
    if (hasProjectInvoice(db, id)) throw new Error('Cannot delete a project that has invoices.')
    return softDeleteById(db, 'projects', id, [['invoices', 'project_id'], ['expense_items', 'project_id'], ['services', 'linked_project_id'], ['quotations', 'project_id'], ['trade_orders', 'project_id']],
      'Cannot delete a project that has quotations, invoices, expenses, orders or linked services.')
  }

  return { list, getById, create, update, softDelete }
}
