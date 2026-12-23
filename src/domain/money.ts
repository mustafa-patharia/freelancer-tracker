import type { Currency, MinorUnits } from './types'

/** Excel ROUND breaks ties away from zero. */
export function roundDecimal(value: number, places = 0): number {
  const scale = 10 ** places
  const magnitude = Math.abs(value) * scale
  const rounded = Math.round(magnitude + Math.min(Number.EPSILON * magnitude, 1e-10))
  return rounded === 0 ? 0 : Math.sign(value) * rounded / scale
}

export function toMinorUnits(major: number): MinorUnits {
  return roundDecimal(major * 100)
}

export function roundConvertedMinor(amount: number, currency: Currency): MinorUnits {
  return currency === 'INR' ? roundDecimal(amount / 100) * 100 : roundDecimal(amount)
}

/**
 * Symbols as each currency is written today. The dirham (U+20C3) and riyal (U+20C1) signs are the
 * new official ones; the app fonts carry them (scripts/add-currency-glyphs.py). Dollars get a
 * country prefix so mixed lists stay clear.
 */
export const CURRENCY_INFO: Record<Currency, { symbol: string; name: string }> = {
  INR: { symbol: '\u20B9', name: 'Indian rupee' },
  AED: { symbol: '\u20C3', name: 'UAE dirham' },
  SAR: { symbol: '\u20C1', name: 'Saudi riyal' },
  USD: { symbol: 'US$', name: 'US dollar' },
  CAD: { symbol: 'CA$', name: 'Canadian dollar' },
  AUD: { symbol: 'A$', name: 'Australian dollar' },
  EUR: { symbol: '\u20AC', name: 'Euro' },
  GBP: { symbol: '\u00A3', name: 'British pound' },
}

export function formatMoney(amount: MinorUnits, currency: Currency): string {
  const sign = amount < 0 ? '-' : ''
  const absolute = Math.abs(amount)
  const whole = String(Math.trunc(absolute / 100))
  const fraction = String(absolute % 100).padStart(2, '0')
  const symbol = CURRENCY_INFO[currency].symbol
  if (currency !== 'INR') {
    return `${sign}${symbol}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`
  }
  // Indian grouping (1,01,472); whole rupees drop the paise, as in the workbook.
  const prefix = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')
  const grouped = prefix ? `${prefix},${whole.slice(-3)}` : whole
  return `${sign}${symbol}${grouped}${fraction === '00' ? '' : `.${fraction}`}`
}
