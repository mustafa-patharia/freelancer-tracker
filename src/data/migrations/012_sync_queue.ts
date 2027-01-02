import type { DbExecutor } from '../db'

/** Tables that sync, parents first, with the columns that identify a row. Exchange rates are fetched by each phone. */
export const SYNC_KEYS = {
  settings: ['key'], categories: ['id'], customers: ['id'], bank_accounts: ['id'], projects: ['id'], quotations: ['id'], services: ['id'],
  service_time_logs: ['id'], catalog_items: ['id'], trade_orders: ['id'], stock_adjustments: ['id'],
  invoices: ['id'], invoice_services: ['invoice_id', 'service_id'], payments: ['id'], expenses: ['id'],
  bank_transfers: ['id'], vendor_bills: ['id'], bill_payments: ['id'], expense_categories: ['id'], people: ['id'], expense_items: ['id'], money_in: ['id'],
  account_checks: ['id'], payment_receipts: ['id'], expense_receipts: ['id'],
} as const
export type SyncTable = keyof typeof SYNC_KEYS

/** Settings that belong to one phone and never leave it. */
export const PHONE_SETTINGS = ['exchange_api_key', 'ai_connection', 'app_lock_enabled', 'hide_amounts', 'appearance', 'reminders'] as const

/** Triggers note every changed row, so no screen can save something that sync misses.
 * Tables made by a later migration are skipped until they exist, and that migration calls this again.
 * A later migration that rebuilds one of these tables must call this again: SQLite drops a table's triggers with it. */
export function installSyncTriggers(tx: DbExecutor) {
  const made = new Set(tx.execute<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").rows._array.map(row => row.name))
  for (const [table, keys] of Object.entries(SYNC_KEYS)) {
    if (!made.has(table)) continue
    const id = keys.map(key => `NEW.${key}`).join(" || '|' || ")
    const when = table === 'settings' ? `WHEN NEW.key NOT IN (${PHONE_SETTINGS.map(key => `'${key}'`).join(', ')})` : ''
    for (const event of ['INSERT', 'UPDATE']) {
      const name = `trg_sync_${table}_${event.toLowerCase()}`
      tx.execute(`DROP TRIGGER IF EXISTS ${name}`)
      tx.execute(`CREATE TRIGGER ${name} AFTER ${event} ON ${table} FOR EACH ROW ${when} BEGIN
        INSERT INTO sync_queue (table_name, row_id) VALUES ('${table}', ${id})
          ON CONFLICT(table_name, row_id) DO UPDATE SET version = version + 1;
      END`)
    }
  }
}

/** Rows waiting to be sent, and where this phone is up to. Both stay on the phone and out of backups. */
export function applyMigration012(tx: DbExecutor) {
  tx.execute(`CREATE TABLE sync_queue (
    table_name TEXT NOT NULL, row_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (table_name, row_id)
  )`)
  tx.execute('CREATE TABLE sync_state (key TEXT PRIMARY KEY, value TEXT)')
  installSyncTriggers(tx)
}
