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

/** The number alone, grouped as its currency writes it: 1,01,472 for rupees, 101,472.00 for the rest. */
export function formatAmount(amount: MinorUnits, currency: Currency): string {
  const absolute = Math.abs(amount)
  const whole = String(Math.trunc(absolute / 100))
  const fraction = String(absolute % 100).padStart(2, '0')
  if (currency !== 'INR') return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`
  // Indian grouping; whole rupees drop the paise, as in the workbook.
  const prefix = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')
  const grouped = prefix ? `${prefix},${whole.slice(-3)}` : whole
  return `${grouped}${fraction === '00' ? '' : `.${fraction}`}`
}

/** What stands in for a figure while amounts are hidden. The length never changes, so it gives no hint of the size. */
export const HIDDEN_AMOUNT = '\u2022\u2022\u2022\u2022'

/** The currency without its figure or sign, for a screen someone else may see. */
export function hideMoney(_amount: MinorUnits, currency: Currency): string {
  return formatMoney(0, currency).replace(/[\d.,]+$/, HIDDEN_AMOUNT)
}

export function formatMoney(amount: MinorUnits, currency: Currency): string {
  // The dirham and riyal signs are wide, so they stand a space apart from the amount. It never breaks across lines.
  const gap = currency === 'AED' || currency === 'SAR' ? '\u00A0' : ''
  return `${amount < 0 ? '-' : ''}${CURRENCY_INFO[currency].symbol}${gap}${formatAmount(amount, currency)}`
}
