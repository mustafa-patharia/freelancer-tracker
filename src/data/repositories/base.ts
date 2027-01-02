import { CURRENCIES, invoiceProjectIds, isFxRate, type Invoice, type RateMap } from '../../domain/index'
import type { DbExecutor, SqlRow, SqlValue } from '../db'
import { nowIsoUtc } from '../ids'

export function queryAll<Row extends object>(
  executor: DbExecutor,
  sql: string,
  params: SqlValue[] = [],
): Row[] {
  return executor.execute<Row>(sql, params).rows._array
}

export function queryOne<Row extends object>(
  executor: DbExecutor,
  sql: string,
  params: SqlValue[] = [],
): Row | null {
  const rows = executor.execute<Row>(sql, params).rows._array
  return rows[0] ?? null
}

export function hasProjectInvoice(executor: DbExecutor, projectId: string): boolean {
  return queryAll<Pick<Invoice, 'project_id' | 'line_items'>>(executor,
    'SELECT project_id, line_items FROM invoices WHERE deleted_at IS NULL AND (project_id = ? OR line_items IS NOT NULL)', [projectId])
    .some(invoice => invoiceProjectIds(invoice).includes(projectId))
}

export function requireFound<Row>(row: Row | null, entity: string, id: string): Row {
  if (row === null) {
    throw new Error(`${entity} not found: ${id}`)
  }
  return row
}

/** A real calendar day, as YYYY-MM-DD. */
export function isDay(text: string) {
  const date = new Date(text + 'T00:00:00Z')
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text
}

type RecordReferences = ReadonlyArray<readonly [table: string, column: string]>

function deletableCondition(table: string, references: RecordReferences) {
  const guards = references.map(([source, column]) =>
    `NOT EXISTS (SELECT 1 FROM ${source} WHERE ${source}.${column} = ${table}.id AND deleted_at IS NULL)`,
  )
  return ['id = ?', 'deleted_at IS NULL', ...guards].join(' AND ')
}

export function canSoftDeleteById(executor: DbExecutor, table: string, id: string, references: RecordReferences) {
  const condition = deletableCondition(table, references)
  return queryOne(executor, `SELECT id FROM ${table} WHERE ${condition}`, [id]) !== null
}

export function softDeleteById(
  executor: DbExecutor,
  table: string,
  id: string,
  references: RecordReferences = [],
  blockedMessage = 'This record is in use.',
): boolean {
  const now = nowIsoUtc()
  const condition = deletableCondition(table, references)
  const result = executor.execute(
    `UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE ${condition}`,
    [now, now, id],
  )
  if ((result.rowsAffected ?? 0) > 0) return true
  if (references.length && queryOne(executor, `SELECT id FROM ${table} WHERE id = ? AND deleted_at IS NULL`, [id])) {
    throw new Error(blockedMessage)
  }
  return false
}

/** Rate maps are stored as JSON text. Anything unreadable is treated as no rates. */
export function parseRates(text: unknown): RateMap | null {
  if (typeof text !== 'string' || !text) return null
  try {
    const value = JSON.parse(text) as Record<string, unknown>
    const rates: RateMap = {}
    for (const currency of CURRENCIES) {
      const rate = value[currency]
      if (typeof rate === 'number' && isFxRate(rate)) rates[currency] = rate
    }
    return Object.keys(rates).length ? rates : null
  } catch {
    return null
  }
}

export function ratesText(rates: RateMap | null | undefined): string | null {
  return rates && Object.keys(rates).length ? JSON.stringify(rates) : null
}
