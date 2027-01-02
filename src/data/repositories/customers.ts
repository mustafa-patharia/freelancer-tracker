import type { DbClient } from '../db'
import { nextCode, nowIsoUtc, uuidV7 } from '../ids'
import type { CreateCustomerInput, CustomerRow } from '../types'
import { canSoftDeleteById, queryAll, queryOne, requireFound, softDeleteById } from './base'

const REFERENCES = [['projects', 'customer_id'], ['services', 'customer_id'], ['invoices', 'customer_id'], ['trade_orders', 'customer_id']] as const

export function createCustomersRepository(db: DbClient) {
  function list(): CustomerRow[] {
    return queryAll<CustomerRow>(
      db,
      'SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY code ASC',
    )
  }

  function getById(id: string): CustomerRow | null {
    return queryOne<CustomerRow>(
      db,
      'SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL',
      [id],
    )
  }

  function nameError(name: string, id = ''): string | undefined {
    if (queryOne(db, 'SELECT id FROM customers WHERE client_name = ? COLLATE NOCASE AND id != ? AND deleted_at IS NULL', [name.trim(), id])) {
      return 'A customer with this client name already exists.'
    }
  }

  function create(input: CreateCustomerInput): CustomerRow {
    const clientName = input.client_name.trim()
    if (!clientName) throw new Error('Client name is required.')
    const id = uuidV7()
    const code = input.code ?? nextCode(db, 'customers', 'CUS-', 3)
    const error = nameError(clientName)
    if (error) throw new Error(error)
    const now = nowIsoUtc()

    db.execute(
      `INSERT INTO customers (
        id, code, client_name, billing_name, billing_address, billing_email,
        tax_id, mobile, website, default_payer, logo_uri, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        id,
        code,
        clientName,
        input.billing_name ?? null,
        input.billing_address ?? null,
        input.billing_email ?? null,
        input.tax_id ?? null,
        input.mobile ?? null,
        input.website ?? null,
        input.default_payer ?? null,
        input.logo_uri ?? null,
        now,
        now,
      ],
    )
    return requireFound(getById(id), 'Customer', id)
  }

  function update(id: string, patch: Partial<CreateCustomerInput>): CustomerRow {
    const existing = requireFound(getById(id), 'Customer', id)
    const clientName =
      patch.client_name !== undefined ? patch.client_name.trim() : existing.client_name
    if (!clientName) throw new Error('Client name is required.')
    const error = nameError(clientName, id)
    if (error) throw new Error(error)
    const now = nowIsoUtc()

    db.execute(
      `UPDATE customers SET
        client_name = ?,
        billing_name = ?,
        billing_address = ?,
        billing_email = ?,
        tax_id = ?,
        mobile = ?,
        website = ?,
        default_payer = ?,
        logo_uri = ?,
        updated_at = ?
      WHERE id = ? AND deleted_at IS NULL`,
      [
        clientName,
        patch.billing_name !== undefined ? patch.billing_name : existing.billing_name,
        patch.billing_address !== undefined ? patch.billing_address : existing.billing_address,
        patch.billing_email !== undefined ? patch.billing_email : existing.billing_email,
        patch.tax_id !== undefined ? patch.tax_id : existing.tax_id,
        patch.mobile !== undefined ? patch.mobile : existing.mobile,
        patch.website !== undefined ? patch.website : existing.website,
        patch.default_payer !== undefined ? patch.default_payer : existing.default_payer,
        patch.logo_uri !== undefined ? patch.logo_uri : existing.logo_uri,
        now,
        id,
      ],
    )
    return requireFound(getById(id), 'Customer', id)
  }

  function canDelete(id: string) {
    return canSoftDeleteById(db, 'customers', id, REFERENCES)
  }

  function softDelete(id: string): boolean {
    return softDeleteById(db, 'customers', id, REFERENCES, 'This customer is used by a project, service or invoice.')
  }

  return { list, getById, create, update, canDelete, softDelete, nameError }
}
