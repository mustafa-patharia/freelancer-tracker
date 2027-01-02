import type { DbClient, DbExecutor, SqlRow, SqlValue } from '../db'
import { MIGRATIONS } from '../migrations'
import { seedStart } from '../migrations/001_initial'
import { DEFAULT_EXPENSE_CATEGORIES, seedExpenseCategories } from '../migrations/014_expense_categories'
import { withoutPaymentGuards } from '../paymentGuards'
import { legacyServiceSubtotal } from '../migrations/009_invoice_service_snapshot'
import type { Invoice, Service, ServiceTimeLog } from '../../domain'

/** Parent-first order; restoration never accepts table/column SQL from the backup. */
export const BACKUP_TABLES = [
  'settings', 'categories', 'customers', 'bank_accounts', 'projects', 'quotations', 'services', 'service_time_logs',
  'catalog_items', 'trade_orders', 'stock_adjustments',
  'invoices', 'invoice_services', 'payments', 'expenses', 'fx_rates', 'bank_transfers', 'vendor_bills',
  'bill_payments', 'expense_categories', 'people', 'expense_items', 'money_in',
  'account_checks', 'payment_receipts', 'expense_receipts',
] as const
/** Credentials stay on the device: never written to a backup, never replaced by one. */
const DEVICE_SETTINGS: readonly unknown[] = ['exchange_api_key', 'ai_connection']
const OLD_VERSIONS: readonly unknown[] = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]
const COMMERCE_TABLES: readonly string[] = ['catalog_items', 'trade_orders', 'stock_adjustments']
/** Cash accounts and their switches arrived in version 11. */
const ACCOUNT_DEFAULTS = { kind: 'bank', use_for_expenses: 1, receive_payments: 1 }
/** People, money in and account checks arrived in version 15. */
const PEOPLE_TABLES: readonly string[] = ['people', 'money_in', 'account_checks']
const PEOPLE_COLUMNS = { for_person_id: null, paid_by_person_id: null }
/** Due dates, GST, TDS and minimum stock arrived in version 24. */
export const TAX_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  invoices: ['due_date', 'gst_rate', 'hsn_sac', 'place_of_supply'], payments: ['tds_amount'],
  vendor_bills: ['gst_amount', 'vendor_gstin'], expense_items: ['gst_amount', 'vendor_gstin'], catalog_items: ['minimum_stock'],
}
const withTaxColumns = (tables: Record<string, SqlRow[]>): Record<string, SqlRow[]> => ({ ...tables, ...Object.fromEntries(Object.entries(TAX_COLUMNS)
  .map(([table, names]) => [table, tables[table]!.map(row => ({ ...Object.fromEntries(names.map(name => [name, null])), ...row }))])) })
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
      !((backup.version === 7 || backup.version === 8) && table === 'invoices' && col === 'billed_service_amount') &&
      !(backup.version! < 11 && table === 'bank_accounts' && col in ACCOUNT_DEFAULTS) &&
      !(backup.version! < 14 && table === 'expense_items' && col === 'category_id') &&
      !(backup.version! < 15 && table === 'expense_items' && col in PEOPLE_COLUMNS) &&
      !(backup.version! < 16 && ((table === 'expense_items' && col === 'billed_amount') || (table === 'money_in' && col === 'expense_id'))) &&
      !(backup.version! < 17 && table === 'customers' && col === 'logo_uri') &&
      !(backup.version! < 18 && table === 'invoices' && col === 'quote_stages') &&
      !(backup.version! < 19 && table === 'invoices' && col === 'line_items') &&
      !(backup.version! < 20 && table === 'invoices' && col === 'sales_order_id') &&
      !(backup.version! < 21 && table === 'vendor_bills' && col === 'purchase_order_id') &&
      !(backup.version! < 22 && table === 'payments' && col === 'bonus_amount') &&
      !(backup.version! < 23 && table === 'payments' && col === 'extra_payment_note') &&
      !(backup.version! < 24 && TAX_COLUMNS[table]?.includes(col)))
    // Receipts arrived in version 10; an older backup simply has none.
    if (table === 'payment_receipts' && backup.version! < 10) continue
    // Expense categories arrived in version 14; an older backup gets the starting ones.
    if (table === 'expense_categories' && backup.version! < 14) continue
    if (PEOPLE_TABLES.includes(table) && backup.version! < 15) continue
    if (table === 'expense_receipts' && backup.version! < 16) continue
    if (table === 'quotations' && backup.version! < 18) continue
    if (COMMERCE_TABLES.includes(table) && backup.version! < 20) continue
    const rows = backup.tables[table]
    if (!Array.isArray(rows)) throw new Error(`Missing table: ${table}.`)
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Object.keys(row).length !== cols.length ||
          cols.some(col => !Object.prototype.hasOwnProperty.call(row, col) || !isSqlValue(row[col]))) throw new Error(`Invalid row in ${table}.`)
    }
  }
  if (backup.version !== VERSION) {
    const customers = backup.tables.customers!.map(row => ({ logo_uri: null, ...row }))
    const invoices = backup.tables.invoices!.map(row => ({ quote_stages: null, line_items: null, sales_order_id: null, ...row }))
    const quotations = backup.tables.quotations ?? []
    const vendor_bills = backup.tables.vendor_bills!.map(row => ({ purchase_order_id: null, ...row }))
    const payments = backup.tables.payments!.map(row => ({ bonus_amount: null, extra_payment_note: null, ...row }))
    const commerce: Record<string, SqlRow[]> = { catalog_items: [], trade_orders: [], stock_adjustments: [] }
    if (backup.version! >= 16) {
      return { ...backup as Backup, version: VERSION, tables: withTaxColumns({ ...commerce, ...backup.tables, customers, invoices, quotations, vendor_bills, payments }) }
    }
    const tables = withTaxColumns({
      ...backup.tables, ...commerce, customers, invoices, quotations, vendor_bills, payments, payment_receipts: backup.tables.payment_receipts ?? [], people: backup.version === 15 ? backup.tables.people! : [],
      money_in: backup.version === 15 ? backup.tables.money_in!.map(row => ({ ...row, expense_id: null })) : [],
      account_checks: backup.version === 15 ? backup.tables.account_checks! : [], expense_receipts: [],
      expense_categories: backup.version! >= 14 ? backup.tables.expense_categories! : [...DEFAULT_EXPENSE_CATEGORIES],
      expense_items: backup.tables.expense_items!.map(row => ({ category_id: null, ...PEOPLE_COLUMNS, ...row, billed_amount: row.invoice_id == null ? null : row.project_amount! })),
    })
    // Versions 12 and 13 only changed sync's own tables and triggers, which are not in a backup.
    if (backup.version! >= 11) return { ...backup as Backup, version: VERSION, tables }
    tables.bank_accounts = tables.bank_accounts!.map(row => ({ ...row, ...ACCOUNT_DEFAULTS }))
    if (backup.version === 9 || backup.version === 10) return { ...backup as Backup, version: VERSION, tables }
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
/** Replaces everything; any failure rolls back the whole replacement. Sync is turned off, so older records never overwrite the online copy unasked. */
export async function restoreBackup(db: DbClient, input: unknown) {
  await db.transaction(tx => withoutPaymentGuards(tx, async () => {
    const backup = validateBackup(tx, input)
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
    tx.execute('DELETE FROM sync_state')
  }))
}

/** Empties the app back to a first start, keys and settings included. Nothing online is touched, because sync is forgotten and its queue emptied. */
export async function resetData(db: DbClient) {
  await db.transaction(tx => withoutPaymentGuards(tx, async () => {
    // A reversal points at another payment, so links are checked once everything is gone.
    tx.execute('PRAGMA defer_foreign_keys = ON')
    for (const table of [...BACKUP_TABLES].reverse()) tx.execute(`DELETE FROM "${table}"`)
    seedStart(tx)
    seedExpenseCategories(tx)
    tx.execute('DELETE FROM sync_queue')
    tx.execute('DELETE FROM sync_state')
  }))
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
