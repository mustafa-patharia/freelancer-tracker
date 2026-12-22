import type { Currency, DailyRates, RateMap } from '../../domain/index'
import type { DbClient } from '../db'
import { nowIsoUtc } from '../ids'
import type { FxRateRow } from '../types'
import { queryAll, queryOne } from './base'

export function createFxRatesRepository(db: DbClient) {
  function list(base: Currency = 'AED', quote: Currency = 'INR'): FxRateRow[] {
    return queryAll<FxRateRow>(
      db,
      'SELECT * FROM fx_rates WHERE base = ? AND quote = ? AND deleted_at IS NULL ORDER BY date DESC',
      [base, quote],
    )
  }

  function getByDate(
    date: string,
    base: Currency = 'AED',
    quote: Currency = 'INR',
  ): FxRateRow | null {
    return queryOne<FxRateRow>(
      db,
      'SELECT * FROM fx_rates WHERE date = ? AND base = ? AND quote = ? AND deleted_at IS NULL',
      [date, base, quote],
    )
  }

  function upsert(input: {
    date: string
    base?: Currency
    quote?: Currency
    rate: number
    fetched_at?: string
  }): FxRateRow {
    const base = input.base ?? 'AED'
    const quote = input.quote ?? 'INR'
    const now = nowIsoUtc()
    const fetchedAt = input.fetched_at ?? now

    db.execute(
      `INSERT INTO fx_rates (
        date, base, quote, rate, fetched_at, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
      ON CONFLICT(date, base, quote) DO UPDATE SET
        rate = excluded.rate,
        fetched_at = excluded.fetched_at,
        updated_at = excluded.updated_at,
        deleted_at = NULL`,
      [input.date, base, quote, input.rate, fetchedAt, now, now],
    )
    return getByDate(input.date, base, quote)!
  }

  function softDelete(
    date: string,
    base: Currency = 'AED',
    quote: Currency = 'INR',
  ): boolean {
    const now = nowIsoUtc()
    const result = db.execute(
      'UPDATE fx_rates SET deleted_at = ?, updated_at = ? WHERE date = ? AND base = ? AND quote = ? AND deleted_at IS NULL',
      [now, now, date, base, quote],
    )
    return (result.rowsAffected ?? 0) > 0
  }

  /**
   * Every stored day as a rate map. A day fetched from the API has USD-based rows; older days have
   * the single AED→INR row. Both read the same way: the base is 1, each quote is its rate.
   */
  function listDays(): DailyRates[] {
    const rows = queryAll<FxRateRow>(db, 'SELECT * FROM fx_rates WHERE deleted_at IS NULL ORDER BY date DESC')
    const days = new Map<string, Map<Currency, RateMap>>()
    for (const row of rows) {
      const bases = days.get(row.date) ?? new Map<Currency, RateMap>()
      const map = bases.get(row.base) ?? { [row.base]: 1 }
      map[row.quote] = row.rate
      bases.set(row.base, map)
      days.set(row.date, bases)
    }
    return [...days].map(([date, bases]) => ({
      date,
      rates: bases.get('USD') ?? [...bases.values()].sort((a, b) => Object.keys(b).length - Object.keys(a).length)[0]!,
    }))
  }

  function getDay(date: string): RateMap | null {
    return listDays().find(day => day.date === date)?.rates ?? null
  }

  return { list, listDays, getDay, getByDate, upsert, softDelete }
}
