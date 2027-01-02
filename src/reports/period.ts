import { showDate } from '../domain/dates'

export type PeriodKind = 'month' | 'quarter' | 'year'
export interface Period { kind: PeriodKind; from: string; to: string; label: string }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const key = (year: number, month: number) => new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7)
export const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)
export const addDays = (day: string, days: number) => new Date(Date.parse(day + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000)

/** The month, quarter or financial year (April to March) a day falls in. */
export function periodOf(kind: PeriodKind, day: string): Period {
  const year = Number(day.slice(0, 4)), month = Number(day.slice(5, 7)) - 1
  const start = kind === 'month' ? key(year, month) : kind === 'quarter' ? key(year, month - month % 3) : key(month < 3 ? year - 1 : year, 3)
  const first = Number(start.slice(0, 4)), at = Number(start.slice(5, 7)) - 1
  const last = key(first, at + (kind === 'month' ? 0 : kind === 'quarter' ? 2 : 11))
  const label = kind === 'month' ? `${MONTHS[at]} ${first}`
    : kind === 'quarter' ? `${MONTHS[at]!.slice(0, 3)} to ${MONTHS[at + 2]!.slice(0, 3)} ${first}` : `FY ${first}-${String(first + 1).slice(2)}`
  return { kind, from: start + '-01', to: monthEnd(last), label }
}
/** The period before or after. */
export const shiftPeriod = (period: Period, by: -1 | 1) => periodOf(period.kind, by < 0 ? addDays(period.from, -1) : addDays(period.to, 1))
export const periodDates = (period: Period) => `${showDate(period.from)} to ${showDate(period.to)}`
