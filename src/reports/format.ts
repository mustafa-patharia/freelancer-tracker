import { formatMoney, type Currency } from '../domain'
import { showDate } from '../domain/dates'
import type { Cell, CellKind } from './types'

/** A value as people read it. Nothing known prints as a dash, which is not zero. */
export function cellText(value: Cell, kind: CellKind, currency: Currency, money: (amount: number, currency: Currency) => string = formatMoney): string {
  if (value === null) return kind === 'text' ? '' : '–'
  if (typeof value === 'object') return money(value.amount, value.currency)
  if (typeof value === 'string') return kind === 'date' && value ? showDate(value) : value
  if (kind === 'money') return money(value, currency)
  if (kind === 'percent') return `${Number((value * 100).toFixed(1))}%`
  return value.toLocaleString('en-IN', { maximumFractionDigits: 4 })
}
