import { CURRENCIES, type Currency } from '../../domain'
import type { DbClient } from '../db'
import { DATASET_NAMES, DATASETS, readDataset, type Cell, type DatasetName, type DataRow } from './datasets'

export interface Query {
  dataset: DatasetName
  from?: string | null
  to?: string | null
  currency?: string | null
  filters?: { field: string; contains: string }[] | null
  group_by?: string | null
  measures?: string[] | null
  limit?: number | null
}
export interface Group { group: string; currency: string | null; values: number[]; records: number }
export interface ChartSpec {
  type: 'bar' | 'line' | 'pie'
  title: string
  /** Null when the chart counts records or hours. */
  currency: Currency | null
  series: string[]
  /** Money is in minor units, like everywhere else in the app. */
  points: { label: string; values: number[] }[]
}

const MAX_ROWS = 60, MAX_GROUPS = 60, MAX_BARS = 10, MAX_SLICES = 5, MAX_MONTHS = 24
const COUNT = 'records'
export const words = (field: string) => field.split('_').map((word, index) => index ? word : word[0]!.toUpperCase() + word.slice(1)).join(' ')

function nextMonth(month: string) {
  const date = new Date(`${month}-01T00:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + 1)
  return date.toISOString().slice(0, 7)
}

/** Checks the request against the listed fields. The messages are written for the model, so it can correct itself. */
function select(db: DbClient, query: Query, today: string) {
  if (!DATASET_NAMES.includes(query.dataset)) throw new Error(`Unknown dataset. Use one of: ${DATASET_NAMES.join(', ')}.`)
  const about = DATASETS[query.dataset], text: readonly string[] = about.text, money: readonly string[] = about.money, numbers: readonly string[] = about.numbers
  const date = 'date' in about ? about.date : undefined
  const need = (field: string, allowed: readonly string[]) => { if (!allowed.includes(field)) throw new Error(`${query.dataset} has no field "${field}" for this. Use one of: ${allowed.join(', ')}.`) }
  for (const filter of query.filters ?? []) need(filter.field, text)
  if (query.group_by) need(query.group_by, text)
  const measures = query.measures?.length ? query.measures.slice(0, 3) : [money[0] ?? numbers[0] ?? COUNT]
  for (const measure of measures) need(measure, [...money, ...numbers, COUNT])
  if ((query.from || query.to) && !date) throw new Error(`${query.dataset} has no dates. Leave out from and to.`)
  for (const bound of [query.from, query.to]) if (bound && !/^\d{4}-\d{2}(-\d{2})?$/.test(bound)) throw new Error('Write from and to as YYYY-MM-DD or YYYY-MM.')
  if (query.currency && !(CURRENCIES as readonly string[]).includes(query.currency)) throw new Error(`Unknown currency. Use one of: ${CURRENCIES.join(', ')}.`)

  const inRange = (value: Cell) => {
    if (typeof value !== 'string') return false
    // A month and a day are compared by the part they share.
    const fits = (bound: string, keep: (order: number) => boolean) => { const size = Math.min(bound.length, value.length); return keep(value.slice(0, size).localeCompare(bound.slice(0, size))) }
    return (!query.from || fits(query.from, order => order >= 0)) && (!query.to || fits(query.to, order => order <= 0))
  }
  const rows = readDataset(db, query.dataset, today).filter(row =>
    (!(query.from || query.to) || inRange(row[date!]!)) &&
    (!query.currency || !text.includes('currency') || row.currency === query.currency) &&
    (query.filters ?? []).every(filter => String(row[filter.field] ?? 'none').toLowerCase().includes(filter.contains.trim().toLowerCase())))
  return { rows, measures, money, date, hasMoney: measures.some(measure => money.includes(measure)) }
}

/** Adds up each group. Currencies are never added together: money in two currencies makes two groups. */
function summarise(rows: readonly DataRow[], by: string | null, measures: readonly string[], split: boolean): Group[] {
  const groups = new Map<string, Group>()
  for (const row of rows) {
    const group = by ? String(row[by] ?? 'None') : 'Total', currency = split ? String(row.currency ?? '') || null : null
    if (split && !currency) continue
    const key = `${group}\n${currency}`
    const total = groups.get(key) ?? { group, currency, values: measures.map(() => 0), records: 0 }
    measures.forEach((measure, index) => { total.values[index]! += measure === COUNT ? 1 : Number(row[measure] ?? 0) })
    total.records++
    groups.set(key, total)
  }
  const list = [...groups.values()]
  return by === 'month' || by === 'year' || by === 'date' ? list.sort((a, b) => a.group.localeCompare(b.group)) : list.sort((a, b) => b.values[0]! - a.values[0]! || a.group.localeCompare(b.group))
}

const clean = (value: number) => Math.round(value * 10_000) / 10_000
/** The model reads ordinary amounts such as 1250.5, never minor units. */
const major = (value: number, isMoney: boolean) => isMoney ? Math.round(value) / 100 : clean(value)

/** Answers a look-up with the app's own figures. It only reads. */
export function lookUp(db: DbClient, query: Query, today: string) {
  const { rows, measures, money, date, hasMoney } = select(db, query, today)
  const show = (group: Group) => ({ ...(group.currency ? { currency: group.currency } : {}), ...Object.fromEntries(measures.map((measure, index) => [measure, major(group.values[index]!, money.includes(measure))])), count: group.records })
  const totals = summarise(rows, null, measures, hasMoney).map(show)
  if (query.group_by) {
    const groups = summarise(rows, query.group_by, measures, hasMoney)
    return { matching_records: rows.length, totals, groups: groups.slice(0, MAX_GROUPS).map(group => ({ [query.group_by!]: group.group, ...show(group) })), ...(groups.length > MAX_GROUPS ? { groups_not_shown: groups.length - MAX_GROUPS } : {}) }
  }
  const limit = Math.min(MAX_ROWS, Math.max(1, Math.trunc(query.limit ?? 20)))
  const newest = date ? [...rows].sort((a, b) => String(b[date] ?? '').localeCompare(String(a[date] ?? ''))) : rows
  return {
    matching_records: rows.length, totals,
    records: newest.slice(0, limit).map(row => Object.fromEntries(Object.entries(row).flatMap(([field, value]) => value === null ? [] : [[field, typeof value === 'number' ? major(value, money.includes(field)) : value]]))),
    ...(rows.length > limit ? { records_not_shown: rows.length - limit } : {}),
  }
}

/** Builds a chart from the records themselves. The model picks what to show and never supplies a number. */
export function buildChart(db: DbClient, query: Query & { type: ChartSpec['type']; title: string }, today: string): ChartSpec {
  if (!query.group_by) throw new Error('A chart needs group_by.')
  const { rows, measures, money, hasMoney } = select(db, query, today)
  if (hasMoney && measures.some(measure => !money.includes(measure))) throw new Error('One chart shows either money or counts, not both.')
  let groups = summarise(rows, query.group_by, measures, hasMoney)
  const currencies = [...new Set(groups.map(group => group.currency))]
  if (currencies.length > 1) throw new Error(`These records are in ${currencies.join(', ')}, which are never added together. Set currency, and make one chart for each.`)
  if (!groups.some(group => group.values.some(value => value !== 0))) throw new Error('There is nothing to show for this. Tell the person so instead of making a chart.')

  let points = groups.map(group => ({ label: group.group, values: group.values }))
  // Slices need parts of one whole; lines need an order.
  let type = query.type
  if (type === 'pie' && (measures.length > 1 || points.length < 2 || points.some(point => point.values[0]! < 0))) type = 'bar'
  if (type === 'pie') points = points.filter(point => point.values[0]! > 0)
  const most = type === 'pie' ? MAX_SLICES : MAX_BARS
  if (query.group_by === 'month' && type !== 'pie') {
    // A month with no records is a real zero, not a missing point.
    const known = new Map(points.filter(point => /^\d{4}-\d{2}$/.test(point.label)).map(point => [point.label, point.values])), labels = [...known.keys()]
    points = []
    for (let label = labels[0]; label && label <= labels.at(-1)!; label = nextMonth(label)) points.push({ label, values: known.get(label) ?? measures.map(() => 0) })
    points = points.slice(-MAX_MONTHS)
  } else if (points.length > most) {
    if (type !== 'pie' && (query.group_by === 'year' || query.group_by === 'date')) points = points.slice(-MAX_BARS)
    else points = [...points.slice(0, most - 1), { label: 'Others', values: measures.map((_, index) => points.slice(most - 1).reduce((sum, point) => sum + point.values[index]!, 0)) }]
  }
  if (type === 'line' && (points.length < 3 || !['month', 'year', 'date'].includes(query.group_by))) type = 'bar'
  return { type, title: query.title.trim().slice(0, 80) || words(measures[0]!), currency: hasMoney ? currencies[0] as Currency : null, series: measures.map(words), points }
}

/** What the model hears back about a chart it asked for. */
export function describeChart(chart: ChartSpec) {
  return { shown: chart.type, currency: chart.currency, points: chart.points.map(point => ({ label: point.label, ...Object.fromEntries(chart.series.map((name, index) => [name, major(point.values[index]!, chart.currency !== null)])) })) }
}
