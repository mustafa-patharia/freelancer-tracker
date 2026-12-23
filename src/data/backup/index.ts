import type { DbClient, DbExecutor, SqlRow, SqlValue } from '../db'
import { MIGRATIONS } from '../migrations'
import { legacyServiceSubtotal } from '../migrations/009_invoice_service_snapshot'
import type { Invoice, Service, ServiceTimeLog } from '../../domain'

/** Parent-first order; restoration never accepts table/column SQL from the backup. */
export const BACKUP_TABLES = [
  'settings', 'categories', 'customers', 'bank_accounts', 'projects', 'services', 'service_time_logs',
  'invoices', 'invoice_services', 'payments', 'expenses', 'fx_rates', 'bank_transfers', 'vendor_bills',
  'bill_payments', 'expense_items', 'payment_receipts',
] as const
/** Credentials stay on the device: never written to a backup, never replaced by one. */
const DEVICE_SETTINGS: readonly unknown[] = ['exchange_api_key']
const OLD_VERSIONS: readonly unknown[] = [7, 8, 9]
const TRIGGERS = ['trg_payments_received_immutable_update', 'trg_payments_received_immutable_delete'] as const
const VERSION = MIGRATIONS.at(-1)!.version
export interface Backup {
  format: 'freelancer-tracker-backup'
  version: number
  createdAt: string
  tables: Record<string, SqlRow[]>
}
function columns(db: DbExecutor, table: string) {
  return db.execute<{ name: string }>(`PRAGMA table_info("${table}")`).rows._array.map(row => row.name)
}
function isSqlValue(value: unknown): value is SqlValue {
  return value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
}
export async function makeBackup(db: DbClient): Promise<Backup> {
  return db.transaction(async tx => ({
    format: 'freelancer-tracker-backup', version: VERSION, createdAt: new Date().toISOString(),
    tables: Object.fromEntries(BACKUP_TABLES.map(table => [table, tx.execute(`SELECT * FROM "${table}"`).rows._array
      .filter(row => table !== 'settings' || !DEVICE_SETTINGS.includes(row.key))])),
  }))
}
export function validateBackup(db: DbExecutor, input: unknown): Backup {
  if (!input || typeof input !== 'object') throw new Error('Invalid backup.')
  const backup = input as Partial<Backup>
  if (backup.format !== 'freelancer-tracker-backup' || (backup.version !== VERSION && !OLD_VERSIONS.includes(backup.version)) || !backup.tables ||
      typeof backup.tables !== 'object') throw new Error('This backup is not compatible with the current app schema.')
  for (const table of BACKUP_TABLES) {
    const cols = columns(db, table).filter(col => !(backup.version === 7 && table === 'projects' && col === 'fixed_fee') &&
      !((backup.version === 7 || backup.version === 8) && table === 'invoices' && col === 'billed_service_amount'))
    // Receipts arrived in version 10; an older backup simply has none.
    if (table === 'payment_receipts' && backup.version !== VERSION) continue
    const rows = backup.tables[table]
    if (!Array.isArray(rows)) throw new Error(`Missing table: ${table}.`)
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Object.keys(row).length !== cols.length ||
          cols.some(col => !Object.prototype.hasOwnProperty.call(row, col) || !isSqlValue(row[col]))) throw new Error(`Invalid row in ${table}.`)
    }
  }
  if (backup.version !== VERSION) {
    const tables: Record<string, SqlRow[]> = { ...backup.tables, payment_receipts: [] }
    if (backup.version === 9) return { ...backup as Backup, version: VERSION, tables }
    if (backup.version === 7) tables.projects = tables.projects!.map(row => ({ ...row, fixed_fee: null }))
    const services = tables.services!.filter(row => row.deleted_at == null) as unknown as Service[]
    const logs = tables.service_time_logs!.filter(row => row.deleted_at == null) as unknown as ServiceTimeLog[]
    tables.invoices = tables.invoices!.map(row => {
      const ids = new Set(tables.invoice_services!.filter(link => link.invoice_id === row.id && link.deleted_at == null).map(link => link.service_id))
      return { ...row, billed_service_amount: row.deleted_at == null
        ? legacyServiceSubtotal(row as unknown as Invoice, services.filter(service => ids.has(service.id)), logs) : null }
    })
    return { ...backup as Backup, version: VERSION, tables }
  }
  return backup as Backup
}
/** Drop only the trusted database's immutable-payment guards inside the restore transaction.
 * Their original SQL is restored before commit; any failure rolls back the whole replacement. */
export async function restoreBackup(db: DbClient, input: unknown) {
  await db.transaction(async tx => {
    const backup = validateBackup(tx, input)
    const guards = TRIGGERS.map(name => {
      const sql = tx.execute<{ sql: string }>('SELECT sql FROM sqlite_master WHERE type=? AND name=?', ['trigger', name]).rows._array[0]?.sql
      if (!sql) throw new Error('Missing payment integrity guard.')
      tx.execute(`DROP TRIGGER "${name}"`)
      return sql
    })
    const deviceSettings = tx.execute('SELECT * FROM settings').rows._array.filter(row => DEVICE_SETTINGS.includes(row.key))
    for (const table of [...BACKUP_TABLES].reverse()) tx.execute(`DELETE FROM "${table}"`)
    for (const table of BACKUP_TABLES) {
      const cols = columns(tx, table)
      const rows = table === 'settings'
        ? [...backup.tables[table]!.filter(row => !DEVICE_SETTINGS.includes(row.key)), ...deviceSettings]
        : [...backup.tables[table]!]
      if (table === 'payments') rows.sort((a, b) => Number(a.reverses_payment_id != null) - Number(b.reverses_payment_id != null))
      const sql = `INSERT INTO "${table}" (${cols.map(col => '"' + col + '"').join(',')}) VALUES (${cols.map(() => '?').join(',')})`
      for (const row of rows) tx.execute(sql, cols.map(col => row[col]!))
    }
    if (tx.execute('PRAGMA foreign_key_check').rows.length) throw new Error('Backup has broken references.')
    for (const guard of guards) tx.execute(guard)
  })
}

// UTF-8 base64 without Node/DOM APIs, to share with the existing native file module.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
export function encodeBackup(data: Backup) {
  const bytes = encodeURIComponent(JSON.stringify(data)).replace(/%([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
  let result = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes.charCodeAt(i), b = bytes.charCodeAt(i + 1) || 0, c = bytes.charCodeAt(i + 2) || 0
    result += alphabet[a >> 2]! + alphabet[((a & 3) << 4) | (b >> 4)]! +
      (i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=') +
      (i + 2 < bytes.length ? alphabet[c & 63] : '=')
  }
  return result
}
export function decodeBackup(encoded: string): unknown {
  const clean = encoded.replace(/\s/g, '')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) throw new Error('Invalid backup file.')
  let percent = ''
  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]!), b = alphabet.indexOf(clean[i + 1]!)
    const c = alphabet.indexOf(clean[i + 2]!), d = alphabet.indexOf(clean[i + 3]!)
    if (a < 0 || b < 0) throw new Error('Invalid backup encoding.')
    const append = (value: number) => { percent += '%' + value.toString(16).padStart(2, '0') }
    append((a << 2) | (b >> 4))
    if (c >= 0) append(((b & 15) << 4) | (c >> 2))
    if (d >= 0) append(((c & 3) << 6) | d)
  }
  return JSON.parse(decodeURIComponent(percent))
}
