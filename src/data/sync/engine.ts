import type { DbClient, DbExecutor, SqlRow, SqlValue } from '../db'
import { nowIsoUtc } from '../ids'
import { MIGRATIONS } from '../migrations'
import { TAX_COLUMNS } from '../backup'
import { PHONE_SETTINGS, SYNC_KEYS, type SyncTable } from '../migrations/012_sync_queue'
import { seedExpenseCategories } from '../migrations/014_expense_categories'
import { withoutPaymentGuards } from '../paymentGuards'

export interface RemoteRow {
  table_name: string
  record_id: string
  data: SqlRow
  schema_version: number
  seq: number
}
export interface OutgoingRow {
  table_name: SyncTable
  record_id: string
  data: SqlRow
  file: string | null
  schema_version: number
  updated_at: string
}
/** The online side. `pull` returns rows after a number, lowest first. `push` keeps whichever version is newest
 * and returns how many of these rows it took. */
export interface RemoteStore {
  pull(after: number, limit: number): Promise<RemoteRow[]>
  file(table: string, id: string): Promise<string | null>
  push(rows: OutgoingRow[]): Promise<number>
}
export interface SyncResult { received: number; sent: number; notes: string[] }

const VERSION = MIGRATIONS.at(-1)!.version
const TABLES = Object.keys(SYNC_KEYS) as SyncTable[]
const PAGE = 500, BATCH = 200
/** Each list of categories, and the records that use it. */
const CATEGORIES: Partial<Record<SyncTable, SyncTable>> = { categories: 'projects', expense_categories: 'expense_items' }
/** What counts as someone's data. Settings and categories exist on every new phone. */
const RECORDS = TABLES.filter(table => table !== 'settings' && !CATEGORIES[table])

const isTable = (name: string): name is SyncTable => Object.prototype.hasOwnProperty.call(SYNC_KEYS, name)
const rowId = (table: SyncTable, row: SqlRow) => SYNC_KEYS[table].map(key => row[key]).join('|')
const whereId = (table: SyncTable) => SYNC_KEYS[table].join(" || '|' || ") + ' = ?'
const all = <Row extends object = SqlRow>(db: DbExecutor, sql: string, params: SqlValue[] = []) => db.execute<Row>(sql, params).rows._array

// State -------------------------------------------------------------------------------------------------------------

export function getSyncState(db: DbExecutor, key: string): string | null {
  return all<{ value: string | null }>(db, 'SELECT value FROM sync_state WHERE key = ?', [key])[0]?.value ?? null
}
export function setSyncState(db: DbExecutor, key: string, value: string | null) {
  db.execute('INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value])
}
export function pendingCount(db: DbExecutor): number {
  return all<{ n: number }>(db, 'SELECT count(*) AS n FROM sync_queue')[0]!.n
}
export function hasRecords(db: DbExecutor): boolean {
  return RECORDS.some(table => all(db, `SELECT 1 AS x FROM ${table} WHERE deleted_at IS NULL LIMIT 1`).length > 0)
}

// Receiving ---------------------------------------------------------------------------------------------------------

async function pullAll(remote: RemoteStore, after: number): Promise<RemoteRow[]> {
  const rows: RemoteRow[] = []
  for (;;) {
    const page = await remote.pull(rows.at(-1)?.seq ?? after, PAGE)
    rows.push(...page)
    if (page.length < PAGE) break
  }
  if (rows.some(row => row.schema_version > VERSION)) throw new Error('Another phone uses a newer version of the app. Update the app on this phone to sync.')
  return rows
}

const isReceipt = (table: string) => table === 'payment_receipts' || table === 'expense_receipts'

/** Receipt files travel on their own, and only the ones this phone is missing. */
async function pullFiles(db: DbClient, remote: RemoteStore, rows: RemoteRow[], everything: boolean) {
  const files = new Map<string, string>()
  for (const row of rows) {
    if (!isReceipt(row.table_name) || row.data.deleted_at != null) continue
    const have = everything ? undefined : all<{ updated_at: string }>(db, `SELECT updated_at FROM ${row.table_name} WHERE id = ?`, [row.record_id])[0]
    if (have && have.updated_at >= String(row.data.updated_at)) continue
    const file = await remote.file(row.table_name, row.record_id)
    if (file == null) throw new Error(`A ${row.table_name === 'payment_receipts' ? 'payment' : 'expense'} receipt could not be downloaded. Sync again.`)
    files.set(row.table_name + ':' + row.record_id, file)
  }
  return files
}

function checked(row: RemoteRow, columns: Set<string>): SqlRow {
  const table = row.table_name as SyncTable
  const data: SqlRow = {}
  for (const [column, value] of Object.entries(row.data ?? {})) {
    if (!columns.has(column)) continue
    if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) throw new Error(`Online data for ${table} is not valid.`)
    data[column] = value
  }
  if (rowId(table, data) !== row.record_id || typeof data.updated_at !== 'string') throw new Error(`Online data for ${table} is not valid.`)
  if (row.schema_version < 16) {
    if (table === 'expense_items') data.billed_amount = data.invoice_id == null ? null : data.project_amount ?? null
    if (table === 'money_in') data.expense_id = null
  }
  if (row.schema_version < 19 && table === 'invoices') data.line_items = null
  if (row.schema_version < 20 && table === 'invoices') data.sales_order_id = null
  if (row.schema_version < 21 && table === 'vendor_bills') data.purchase_order_id = null
  if (row.schema_version < 22 && table === 'payments') data.bonus_amount = null
  if (row.schema_version < 23 && table === 'payments') data.extra_payment_note = null
  if (row.schema_version < 24) for (const column of TAX_COLUMNS[table] ?? []) data[column] = null
  return data
}

/** Later than both now and what the row already says, so the correction is the newest version everywhere. */
function after(updated: SqlValue | undefined): string {
  const now = nowIsoUtc(), last = Date.parse(String(updated))
  return last >= Date.parse(now) ? new Date(last + 1).toISOString() : now
}

const CODED: Partial<Record<SyncTable, string>> = { customers: 'Customer', bank_accounts: 'Account', services: 'Service', quotations: 'Quotation', catalog_items: 'Catalog item', trade_orders: 'Order', invoices: 'Invoice', payments: 'Payment' }
const NAMED: Partial<Record<SyncTable, string>> = { customers: 'client_name', projects: 'name', people: 'name' }
/** Only one live row may hold each of these, so the newer one stays. */
const SINGLE: Partial<Record<SyncTable, { columns: string[]; what: string; when?: (row: SqlRow) => boolean; and?: string }[]>> = {
  categories: [{ columns: ['name'], what: '' }],
  expense_categories: [{ columns: ['name'], what: '' }],
  invoice_services: [{ columns: ['service_id'], what: 'A service was on two invoices' }],
  payment_receipts: [{ columns: ['payment_id'], what: 'A payment had two receipts' }],
  expense_receipts: [{ columns: ['expense_id'], what: 'An expense had two receipts' }],
  expenses: [
    { columns: ['month', 'currency'], what: 'A month had two expense totals', when: row => row.bank_account_id == null, and: 'bank_account_id IS NULL' },
    { columns: ['month', 'bank_account_id'], what: 'A month had two expense totals', when: row => row.bank_account_id != null },
  ],
}

function freeCode(tx: DbExecutor, table: SyncTable, code: string): string {
  const [, prefix = code + '-', digits = ''] = code.match(/^(.*?)(\d+)$/) ?? []
  const used = all<{ code: string }>(tx, `SELECT code FROM ${table}`).map(row => row.code)
  const highest = used.reduce((max, value) => value.startsWith(prefix) && /^\d+$/.test(value.slice(prefix.length)) ? Math.max(max, Number(value.slice(prefix.length))) : max, Number(digits || 1))
  return prefix + String(highest + 1).padStart(digits.length, '0')
}
function freeName(tx: DbExecutor, table: SyncTable, column: string, name: string): string {
  for (let n = 2; ; n++) if (!all(tx, `SELECT 1 AS x FROM ${table} WHERE ${column} = ? AND deleted_at IS NULL`, [`${name} (${n})`]).length) return `${name} (${n})`
}

/** Two phones can use the same number or name while offline. The record made later gives way, on every phone alike,
 * because an ID starts with the time it was made. Whatever is changed here is newer than both, so it is sent back. */
function settleClashes(tx: DbExecutor, table: SyncTable, row: SqlRow, notes: string[]): SqlRow {
  const id = rowId(table, row)
  let next = row
  const mine = (sql: string, params: SqlValue[]) => all(tx, `SELECT * FROM ${table} WHERE ${sql} AND NOT (${whereId(table)})`, [...params, id])[0]
  const change = (local: SqlRow | null, set: SqlRow) => {
    const stamped = { ...set, updated_at: after((local ?? next).updated_at) }
    if (!local) { next = { ...next, ...stamped }; return }
    const columns = Object.keys(stamped)
    tx.execute(`UPDATE ${table} SET ${columns.map(column => `${column} = ?`).join(', ')} WHERE ${whereId(table)}`, [...columns.map(column => stamped[column as keyof typeof stamped]!), rowId(table, local)])
  }
  const givesWay = (local: SqlRow) => local.deleted_at != null !== (next.deleted_at != null) ? local.deleted_at != null : String(local.id) > String(next.id)

  if (CODED[table] && next.code != null) {
    const local = mine('code = ?', [next.code])
    if (local) {
      const code = freeCode(tx, table, String(next.code)), loser = givesWay(local) ? local : null
      if ((loser ?? next).deleted_at == null) notes.push(`${CODED[table]} ${next.code} was used on two phones. The later one is now ${code}.`)
      change(loser, { code })
    }
  }
  const named = NAMED[table]
  if (named && next.deleted_at == null) {
    const local = mine(`${named} = ? AND deleted_at IS NULL`, [next[named]!])
    if (local) {
      const name = freeName(tx, table, named, String(next[named]))
      notes.push(`"${next[named]}" was added on two phones. The later one is now "${name}".`)
      change(givesWay(local) ? local : null, { [named]: name })
    }
  }
  if (table === 'invoices' && next.deleted_at == null && next.sales_order_id != null) {
    const local = mine('sales_order_id = ? AND deleted_at IS NULL', [next.sales_order_id])
    if (local) {
      notes.push('Two invoices were linked to the same sales order. The later invoice was detached from the order.')
      change(givesWay(local) ? local : null, { sales_order_id: null })
    }
  }
  for (const rule of SINGLE[table] ?? []) {
    if (next.deleted_at != null || (rule.when && !rule.when(next))) continue
    const local = mine([...rule.columns.map(column => `${column} = ?`), 'deleted_at IS NULL', ...(rule.and ? [rule.and] : [])].join(' AND '), rule.columns.map(column => next[column]!))
    if (!local) continue
    if (rule.what) notes.push(`${rule.what}. The newer one was kept.`)
    // Every phone starts with the same categories, so the first made stays and its twin quietly goes.
    const newer = String(local.updated_at) === String(next.updated_at) ? rowId(table, local) > id : String(local.updated_at) > String(next.updated_at)
    const localGoes = CATEGORIES[table] ? givesWay(local) : !newer
    change(localGoes ? local : null, { deleted_at: nowIsoUtc(), ...(isReceipt(table) ? { data: '' } : {}) })
  }
  return next
}

function applyRows(tx: DbExecutor, rows: RemoteRow[], files: Map<string, string>, notes: string[]): number {
  // Parents can arrive after their children, so links are checked when the whole batch is in.
  tx.execute('PRAGMA defer_foreign_keys = ON')
  let received = 0
  const order = new Map(TABLES.map((table, index) => [table as string, index]))
  const columnsOf = new Map<string, Set<string>>()
  const known = rows.filter(row => isTable(row.table_name) && !(row.table_name === 'settings' && (PHONE_SETTINGS as readonly string[]).includes(row.record_id)))
  for (const row of [...known].sort((a, b) => order.get(a.table_name)! - order.get(b.table_name)! || a.seq - b.seq)) {
    const table = row.table_name as SyncTable
    if (!columnsOf.has(table)) columnsOf.set(table, new Set(all<{ name: string }>(tx, `PRAGMA table_info("${table}")`).map(column => column.name)))
    const incoming = checked(row, columnsOf.get(table)!)
    const local = all<{ updated_at: string }>(tx, `SELECT updated_at FROM ${table} WHERE ${whereId(table)}`, [row.record_id])[0]
    if (local && local.updated_at > String(incoming.updated_at)) continue
    if (!local || local.updated_at < String(incoming.updated_at)) {
      if (isReceipt(table)) incoming.data = incoming.deleted_at == null ? files.get(table + ':' + row.record_id) ?? '' : ''
      const settled = settleClashes(tx, table, incoming, notes)
      const columns = Object.keys(settled), keys = SYNC_KEYS[table] as readonly string[]
      tx.execute(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
        ON CONFLICT(${keys.join(', ')}) DO UPDATE SET ${columns.filter(column => !keys.includes(column)).map(column => `${column} = excluded.${column}`).join(', ')}`, columns.map(column => settled[column]!))
      received++
      if (settled !== incoming) continue
    }
    tx.execute('DELETE FROM sync_queue WHERE table_name = ? AND row_id = ?', [table, row.record_id])
  }
  // Records follow a category to its surviving twin. A category in use can't be deleted any other way.
  for (const [list, users] of Object.entries(CATEGORIES)) {
    for (const user of all<{ id: string; updated_at: string; twin: string }>(tx, `SELECT u.id, u.updated_at, live.id AS twin FROM ${users} u
        JOIN ${list} gone ON gone.id = u.category_id AND gone.deleted_at IS NOT NULL
        JOIN ${list} live ON live.name = gone.name AND live.deleted_at IS NULL WHERE u.deleted_at IS NULL`)) {
      tx.execute(`UPDATE ${users} SET category_id = ?, updated_at = ? WHERE id = ?`, [user.twin, after(user.updated_at), user.id])
    }
  }
  return received
}

// Sending -----------------------------------------------------------------------------------------------------------

async function pushAll(db: DbClient, remote: RemoteStore): Promise<number> {
  const order = `CASE table_name ${TABLES.map((table, index) => `WHEN '${table}' THEN ${index}`).join(' ')} END`
  let sent = 0
  for (;;) {
    const batch: OutgoingRow[] = [], covered: { table_name: SyncTable; row_id: string; version: number }[] = []
    await db.transaction(async tx => { for (const item of all<(typeof covered)[number]>(tx, `SELECT * FROM sync_queue ORDER BY ${order}, row_id LIMIT ${BATCH}`)) {
      const receipt = isReceipt(item.table_name)
      const row = all(tx, `SELECT * FROM ${item.table_name} WHERE ${whereId(item.table_name)}`, [item.row_id])[0]
      // Send rows containing attachments one at a time to keep requests small.
      const attachment = receipt || (item.table_name === 'customers' && row?.logo_uri != null) || (item.table_name === 'settings' && item.row_id === 'business_logo')
      if (attachment && batch.length) break
      covered.push(item)
      if (!row) continue
      const { data: file, ...rest } = row
      batch.push({ table_name: item.table_name, record_id: item.row_id, data: receipt ? rest : row, file: receipt ? String(file ?? '') : null, schema_version: VERSION, updated_at: String(row.updated_at) })
      if (attachment) break
    } })
    if (!covered.length) return sent
    const taken = batch.length ? await remote.push(batch) : 0
    await db.transaction(async tx => {
      // A row edited while it was being sent has a new version, and stays in the queue.
      for (const item of covered) tx.execute('DELETE FROM sync_queue WHERE table_name = ? AND row_id = ? AND version = ?', [item.table_name, item.row_id, item.version])
      // Something newer is already online, so the next run reads everything again and both sides end up the same.
      if (taken < batch.length) setSyncState(tx, 'cursor', '0')
    })
    sent += taken
  }
}

// Whole runs --------------------------------------------------------------------------------------------------------

async function finish(db: DbClient, remote: RemoteStore, received: number, notes: string[]): Promise<SyncResult> {
  const sent = await pushAll(db, remote)
  setSyncState(db, 'synced_at', nowIsoUtc())
  return { received, sent, notes }
}

/** Receives what is new online, then sends what changed here. */
export async function syncNow(db: DbClient, remote: RemoteStore): Promise<SyncResult> {
  const cursor = Number(getSyncState(db, 'cursor') ?? 0), notes: string[] = []
  const rows = await pullAll(remote, cursor)
  const files = await pullFiles(db, remote, rows, false)
  const received = rows.length ? await db.transaction(tx => withoutPaymentGuards(tx, async () => {
    const count = applyRows(tx, rows, files, notes)
    setSyncState(tx, 'cursor', String(rows.at(-1)!.seq))
    return count
  })) : 0
  return finish(db, remote, received, notes)
}

export type FirstSync = 'send' | 'merge' | 'receive' | 'ask'

/** What the first sync has to do. It asks only when this phone and the online copy hold different people's data. */
export async function planFirstSync(db: DbClient, remote: RemoteStore): Promise<FirstSync> {
  const rows = (await pullAll(remote, 0)).filter(row => isTable(row.table_name))
  if (!rows.length) return 'send'
  if (!hasRecords(db)) return 'receive'
  const records = rows.filter(row => (RECORDS as string[]).includes(row.table_name))
  if (!records.length) return 'merge'
  const shared = records.some(row => all(db, `SELECT 1 AS x FROM ${row.table_name} WHERE ${whereId(row.table_name as SyncTable)}`, [row.record_id]).length > 0)
  return shared ? 'merge' : 'ask'
}

/** The first sync with an account. `receive` replaces what is on this phone with the online copy. */
export async function firstSync(db: DbClient, remote: RemoteStore, plan: Exclude<FirstSync, 'ask'>): Promise<SyncResult> {
  const notes: string[] = [], replace = plan === 'receive'
  const rows = await pullAll(remote, 0)
  if (replace && !rows.length) throw new Error('There is nothing online to receive yet.')
  const files = await pullFiles(db, remote, rows, replace)
  const received = await db.transaction(tx => withoutPaymentGuards(tx, async () => {
    if (replace) {
      const mine = PHONE_SETTINGS.map(() => '?').join(', ')
      tx.execute('PRAGMA defer_foreign_keys = ON')
      for (const table of [...TABLES].reverse()) {
        if (table === 'settings') tx.execute(`DELETE FROM settings WHERE key NOT IN (${mine})`, [...PHONE_SETTINGS])
        else tx.execute(`DELETE FROM ${table}`)
      }
      tx.execute('DELETE FROM sync_queue')
      // An online copy from before expense categories has none, so this phone keeps the starting ones.
      if (!rows.some(row => row.table_name === 'expense_categories')) seedExpenseCategories(tx)
    } else {
      for (const table of TABLES) {
        const id = SYNC_KEYS[table].join(" || '|' || ")
        const where = table === 'settings' ? `key NOT IN (${PHONE_SETTINGS.map(key => `'${key}'`).join(', ')})` : '1 = 1'
        tx.execute(`INSERT INTO sync_queue (table_name, row_id) SELECT '${table}', ${id} FROM ${table} WHERE ${where} ON CONFLICT(table_name, row_id) DO NOTHING`)
      }
    }
    const count = applyRows(tx, rows, files, notes)
    setSyncState(tx, 'cursor', String(rows.at(-1)?.seq ?? 0))
    return count
  }))
  return finish(db, remote, received, notes)
}

/** Forgets the connection. Everything stays on this phone and online. */
export function forgetSync(db: DbExecutor) { db.execute('DELETE FROM sync_state') }
