import { roundConvertedMinor } from './money'
import type { Currency, MinorUnits, RateMap } from './types'

export function isFxRate(rate: number | null | undefined): rate is number {
  return rate != null && Number.isFinite(rate) && rate > 0
}

/** Units of `to` for one unit of `from`, or null when the map lacks either currency. */
export function crossRate(rates: RateMap | null | undefined, from: Currency, to: Currency): number | null {
  if (from === to) return 1
  const a = rates?.[from]
  const b = rates?.[to]
  return isFxRate(a) && isFxRate(b) ? b / a : null
}

/** A map holding one pair: 1 `from` = `rate` `to`. */
export function pairRates(from: Currency, to: Currency, rate: number): RateMap {
  return from === to ? { [from]: 1 } : { [from]: 1, [to]: rate }
}

/** Sets the `from`→`to` rate inside a map, keeping every other cross rate to `from`. */
export function withPairRate(rates: RateMap | null, from: Currency, to: Currency, rate: number): RateMap {
  if (from === to) return { ...rates }
  const base = rates?.[from]
  return isFxRate(base) ? { ...rates, [to]: base * rate } : { ...rates, ...pairRates(from, to, rate) }
}

/** Keeps only the listed currencies, so a stored snapshot carries no unused rates. */
export function pickRates(rates: RateMap | null | undefined, currencies: readonly Currency[]): RateMap | null {
  if (!rates) return null
  const picked: RateMap = {}
  for (const currency of new Set(currencies)) {
    const value = rates[currency]
    if (isFxRate(value)) picked[currency] = value
  }
  return Object.keys(picked).length ? picked : null
}

export function convertMoney(
  amount: MinorUnits, from: Currency, to: Currency, rates: RateMap | null | undefined,
): MinorUnits | null {
  if (from === to) return amount
  const rate = crossRate(rates, from, to)
  return rate == null ? null : roundConvertedMinor(amount * rate, to)
}
