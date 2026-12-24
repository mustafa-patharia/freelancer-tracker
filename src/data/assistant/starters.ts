import type { DbClient } from '../db'
import { readDataset, type DatasetName } from './datasets'

const MOST = 5

/** Questions worth asking now, chosen from what the records hold. Empty when there is nothing to ask about yet. */
export function starterQuestions(db: DbClient, today: string): string[] {
  const month = today.slice(0, 7), read = (name: DatasetName) => readDataset(db, name, today)
  const names = (rows: ReturnType<typeof read>) => [...new Set(rows.flatMap(row => row.customer ? [String(row.customer)] : []))]
  const owing = names(read('invoices').filter(row => Number(row.left_to_receive) > 0)), payments = read('payments'), spending = read('spending')
  const questions = [
    owing.length === 1 ? `What does ${owing[0]} still owe me?` : owing.length > 1 && 'Who still owes me money?',
    read('services').some(row => row.billed === 'Not invoiced') && 'Which services have I not invoiced yet?',
    read('bills').some(row => Number(row.left_to_pay) > 0) && 'Which bills should I pay next?',
    new Set(payments.map(row => row.month)).size > 1 && 'How has my income changed over time?',
    spending.some(row => row.month === month) ? 'Where did my money go this month?' : spending.length > 0 && 'What do I spend the most on?',
    names(payments).length > 1 && 'Which customers pay me the most?',
    payments.length > 0 && spending.length > 0 && 'How much do I keep of what I earn?',
  ]
  return questions.filter((question): question is string => !!question).slice(0, MOST)
}
