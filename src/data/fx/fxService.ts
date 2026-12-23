import { CURRENCIES, isFxRate, roundDecimal, type RateMap } from '../../domain/index'
import type { DbClient } from '../db'
import { nowIsoUtc } from '../ids'
import { createFxRatesRepository } from '../repositories/fxRates'
import { getExchangeApiKey } from './env'

export type FxFetch = (url: string) => Promise<{
  ok: boolean
  status: number
  json: () => Promise<unknown>
}>

export interface FxLookupResult {
  date: string
  /** Units of each supported currency per 1 USD. */
  rates: RateMap
  fromCache: boolean
}

type ExchangeApiResponse = {
  result?: string
  'error-type'?: string
  conversion_rates?: Record<string, unknown>
}

const inFlightByDb = new WeakMap<DbClient, Map<string, Promise<FxLookupResult>>>()

function defaultFetch(): FxFetch {
  const fn = (globalThis as { fetch?: FxFetch }).fetch
  if (typeof fn !== 'function') {
    throw new Error('Network access is unavailable.')
  }
  return fn
}

export function buildExchangeRateUrl(apiKey: string): string {
  return `https://v6.exchangerate-api.com/v6/${encodeURIComponent(apiKey)}/latest/USD`
}

function covers(rates: RateMap | null): rates is RateMap {
  return rates != null && CURRENCIES.every(currency => isFxRate(rates[currency]))
}

/**
 * Rates for every supported currency on `date`, from the cache or one API call.
 * The API serves today's rates, so a past date with no cached day gets today's rates.
 */
export async function getDailyRates(
  db: DbClient,
  date: string = nowIsoUtc().slice(0, 10),
  options?: { apiKey?: string; fetchImpl?: FxFetch },
): Promise<FxLookupResult> {
  const day = date.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new Error(`Invalid FX date: ${date}`)
  }

  const fxRepo = createFxRatesRepository(db)
  const cached = fxRepo.getDay(day)
  if (covers(cached)) return { date: day, rates: cached, fromCache: true }

  let dbInFlight = inFlightByDb.get(db)
  if (!dbInFlight) {
    dbInFlight = new Map()
    inFlightByDb.set(db, dbInFlight)
  }
  const pending = dbInFlight.get(day)
  if (pending) return pending

  const requestPromise = (async (): Promise<FxLookupResult> => {
    const apiKey = options?.apiKey ?? getExchangeApiKey()
    if (!apiKey) throw new Error('EXCHANGE_API_KEY is not configured.')

    const fetchImpl = options?.fetchImpl ?? defaultFetch()
    const response = await fetchImpl(buildExchangeRateUrl(apiKey))
    if (!response.ok) throw new Error(`FX API request failed with HTTP ${response.status}.`)

    const payload = (await response.json()) as ExchangeApiResponse
    if (payload.result && payload.result !== 'success') {
      throw new Error(`FX API returned error: ${payload['error-type'] ?? payload.result}`)
    }

    const rates: RateMap = {}
    for (const currency of CURRENCIES) {
      const raw = payload.conversion_rates?.[currency]
      if (typeof raw !== 'number' || !isFxRate(raw)) {
        throw new Error(`FX API response missing a valid ${currency} rate.`)
      }
      rates[currency] = roundDecimal(raw, 6)
    }
    const fetchedAt = nowIsoUtc()
    for (const currency of CURRENCIES) {
      if (currency === 'USD') continue
      fxRepo.upsert({ date: day, base: 'USD', quote: currency, rate: rates[currency]!, fetched_at: fetchedAt })
    }
    return { date: day, rates, fromCache: false }
  })().finally(() => {
    dbInFlight?.delete(day)
  })

  dbInFlight.set(day, requestPromise)
  return requestPromise
}
