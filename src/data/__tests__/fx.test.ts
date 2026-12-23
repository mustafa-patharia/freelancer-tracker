// @ts-ignore Bun provides bun:test for running unit and repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { openDatabase, setDbDriver, type DbClient } from '../db'
import { crossRate } from '../../domain/index'
import { getDailyRates, type FxFetch } from '../fx/index'
import { runMigrations } from '../migrations/index'
import { createRepositories, type Repositories } from '../repositories/index'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient
let repos: Repositories

beforeEach(async () => {
  setDbDriver(createBunSqliteDriver())
  db = openDatabase(':memory:')
  await runMigrations(db)
  repos = createRepositories(db)
})

afterEach(() => {
  db.close()
  setDbDriver(null)
})

const USD_RATES = { USD: 1, INR: 85.123456789, AED: 3.6725, SAR: 3.75, CAD: 1.37, AUD: 1.52, EUR: 0.86, GBP: 0.74 }

test('FX service fetches every currency once per day and caches it', async () => {
  let fetchCount = 0
  let requestedUrl = ''
  const mockFetch: FxFetch = async (url) => {
    fetchCount++
    requestedUrl = url
    return { ok: true, status: 200, json: async () => ({ result: 'success', base_code: 'USD', conversion_rates: USD_RATES }) }
  }
  const options = { apiKey: 'test-key-only', fetchImpl: mockFetch }

  const first = await getDailyRates(db, '2026-12-19', options)
  expect(first).toEqual({ date: '2026-12-19', rates: { ...USD_RATES, INR: 85.123457 }, fromCache: false })
  expect(fetchCount).toBe(1)
  expect(requestedUrl).toBe('https://v6.exchangerate-api.com/v6/test-key-only/latest/USD')

  const second = await getDailyRates(db, '2026-12-19', options)
  expect(second.fromCache).toBe(true)
  expect(crossRate(second.rates, 'AED', 'INR')).toBeCloseTo(85.123457 / 3.6725, 10)
  expect(fetchCount).toBe(1)

  const [c1, c2] = await Promise.all([getDailyRates(db, '2026-12-20', options), getDailyRates(db, '2026-12-20', options)])
  expect(c1.rates).toEqual(c2.rates)
  expect(fetchCount).toBe(2)
})

test('FX service rejects a response that lacks a supported currency', async () => {
  const mockFetch: FxFetch = async () => ({
    ok: true, status: 200, json: async () => ({ result: 'success', conversion_rates: { INR: 85 } }),
  })
  await expect(getDailyRates(db, '2026-12-19', { apiKey: 'k', fetchImpl: mockFetch })).rejects.toThrow('AED')
})
