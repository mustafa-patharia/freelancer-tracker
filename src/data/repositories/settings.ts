import { CURRENCIES, type Currency } from '../../domain/index'
import type { DbClient, DbExecutor } from '../db'
import { nowIsoUtc } from '../ids'
import type { SettingRow } from '../types'
import { queryAll, queryOne } from './base'

export function createSettingsRepository(db: DbClient) {
  function get(key: string): string | null {
    const row = queryOne<SettingRow>(
      db,
      'SELECT * FROM settings WHERE key = ? AND deleted_at IS NULL',
      [key],
    )
    return row?.value ?? null
  }

  function list(): SettingRow[] {
    return queryAll<SettingRow>(
      db,
      'SELECT * FROM settings WHERE deleted_at IS NULL ORDER BY key ASC',
    )
  }

  function getAll(): Record<string, string | null> {
    const map: Record<string, string | null> = {}
    for (const row of list()) {
      map[row.key] = row.value
    }
    return map
  }

  function set(key: string, value: string | null): SettingRow {
    const now = nowIsoUtc()
    db.execute(
      `INSERT INTO settings (key, value, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, NULL)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at,
         deleted_at = NULL`,
      [key, value, now, now],
    )
    return queryOne<SettingRow>(
      db,
      'SELECT * FROM settings WHERE key = ? AND deleted_at IS NULL',
      [key],
    )!
  }

  async function setMany(entries: Record<string, string | null>): Promise<void> {
    await db.transaction(async (tx) => {
      const now = nowIsoUtc()
      for (const [key, value] of Object.entries(entries)) {
        tx.execute(
          `INSERT INTO settings (key, value, created_at, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, NULL)
           ON CONFLICT(key) DO UPDATE SET
             value = excluded.value,
             updated_at = excluded.updated_at,
             deleted_at = NULL`,
          [key, value, now, now],
        )
      }
    })
  }

  function softDelete(key: string): boolean {
    const now = nowIsoUtc()
    const result = db.execute(
      'UPDATE settings SET deleted_at = ?, updated_at = ? WHERE key = ? AND deleted_at IS NULL',
      [now, now, key],
    )
    return (result.rowsAffected ?? 0) > 0
  }

  return { get, list, getAll, set, setMany, softDelete }
}

export const HOME_CURRENCY_KEY = 'home_currency'

/** The currency you live in: the default for expenses and an invoice's second currency. INR until changed. */
export function getHomeCurrency(executor: DbExecutor): Currency {
  const row = queryOne<SettingRow>(executor, 'SELECT * FROM settings WHERE key = ? AND deleted_at IS NULL', [HOME_CURRENCY_KEY])
  const value = row?.value as Currency | null | undefined
  return value && (CURRENCIES as readonly string[]).includes(value) ? value : 'INR'
}

/** Legacy currency-only opening savings, retained for old imports and backups. */
export function openingSavingsKey(currency: Currency) {
  return `opening_savings_${currency}`
}

/** Unassigned money from before opening balances belonged to bank accounts. */
export function getLegacyOpeningBalance(executor: DbExecutor, currency: Currency): number {
  const row = queryOne<SettingRow>(executor, 'SELECT * FROM settings WHERE key = ? AND deleted_at IS NULL', [openingSavingsKey(currency)])
  const value = Number(row?.value ?? 0)
  return Number.isSafeInteger(value) ? value : 0
}

export function listLegacyOpeningBalances(executor: DbExecutor) {
  return CURRENCIES.map(currency => ({ currency, amount: getLegacyOpeningBalance(executor, currency) }))
    .filter(({ amount }) => amount !== 0)
}

/** The account expenses in a currency are usually paid from, chosen beforehand on a new expense. */
export const defaultAccountKey = (currency: Currency) => `default_account_${currency}`
