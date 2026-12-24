import type { DbClient } from '../db'
import { DATASET_NAMES } from './datasets'
import { buildChart, describeChart, lookUp, type ChartSpec, type Query } from './query'

const text = (description: string) => ({ type: 'string', description })
const query = {
  dataset: { type: 'string', enum: DATASET_NAMES },
  from: text('First day or month to include, YYYY-MM-DD or YYYY-MM'),
  to: text('Last day or month to include, YYYY-MM-DD or YYYY-MM'),
  currency: text('Three-letter code, to keep one currency only'),
  filters: { type: 'array', description: 'Keep records whose text field contains this. Every filter must match.', items: { type: 'object', properties: { field: { type: 'string' }, contains: { type: 'string' } }, required: ['field', 'contains'] } },
  measures: { type: 'array', items: { type: 'string' }, description: 'Up to 3 measures to add up. Leave out for the main one.' },
}
const tool = (name: string, description: string, properties: object, required: string[]) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })

/** The only two things the AI can do. Both read; neither can change a record. */
export const TOOLS = [
  tool('look_up', 'Finds records and adds them up. With group_by it returns one total per group; without it, the newest matching records and their total.',
    { ...query, group_by: text('Text field to group by, such as month or customer'), limit: { type: 'integer', description: 'How many records to return, 60 at most' } }, ['dataset']),
  tool('show_chart', 'Draws a chart from the records, shown with your answer, and returns the points it shows. Use line for change over time, bar to compare, pie for parts of a whole. One currency per chart.',
    { type: { type: 'string', enum: ['bar', 'line', 'pie'] }, title: text('Short, in Title Case'), ...query, group_by: text('Text field that makes the bars, points or slices') }, ['type', 'title', 'dataset', 'group_by']),
]

/** Says what a request is doing, for the person waiting. */
export function describeTool(name: string, input: string): string {
  const dataset = /"dataset"\s*:\s*"(\w+)"/.exec(input)?.[1]
  const subject = dataset === 'monthly_summary' ? 'monthly totals' : dataset?.replace(/_/g, ' ') ?? 'records'
  return name === 'show_chart' ? `Drawing your ${subject}…` : `Reading your ${subject}…`
}

/** Runs one request from the AI. A bad one is answered with what is wrong, so the AI can correct itself. */
export function runTool(db: DbClient, name: string, input: string, today: string, onChart: (chart: ChartSpec) => void): string {
  try {
    const request = JSON.parse(input || '{}') as Query & { type: ChartSpec['type']; title: string }
    if (name === 'look_up') return JSON.stringify(lookUp(db, request, today))
    if (name !== 'show_chart') throw new Error(`There is no tool called ${name}.`)
    const chart = buildChart(db, { ...request, title: String(request.title ?? '') }, today)
    onChart(chart)
    return JSON.stringify(describeChart(chart))
  } catch (failure) {
    return JSON.stringify({ error: failure instanceof SyntaxError ? 'The input was not valid JSON.' : failure instanceof Error ? failure.message : 'This could not be read.' })
  }
}
