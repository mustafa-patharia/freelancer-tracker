import type { Currency, CurrencyTotals } from '../../domain/index'
import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { ExpenseItemRow, MoneyInRow, PersonRow } from '../types'
import { canSoftDeleteById, queryAll, queryOne, requireFound, softDeleteById } from './base'

const REFERENCES = [['expense_items', 'for_person_id'], ['expense_items', 'paid_by_person_id'], ['money_in', 'person_id']] as const

/** One thing that changed what a person owes. `change` is positive when they owe more. */
export interface PersonActivity {
  key: string
  date: string
  description: string
  what: 'Recoverable expense' | 'Third-party payment' | 'Repayment' | 'Advance'
  currency: Currency
  change: number
  source: 'expense' | 'money-in'
  sourceId: string
}

export function createPeopleRepository(db: DbClient) {
  const list = () => queryAll<PersonRow>(db, 'SELECT * FROM people WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE')
  const getById = (id: string) => queryOne<PersonRow>(db, 'SELECT * FROM people WHERE id = ? AND deleted_at IS NULL', [id])
  const byName = (name: string) => queryOne<PersonRow>(db, 'SELECT * FROM people WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL', [name.trim()])

  function clean(input: string, id?: string) {
    const name = input.trim()
    if (!name) throw new Error('Enter a name.')
    const same = byName(name)
    if (same && same.id !== id) throw new Error(`${same.name} is already in your list.`)
    return name
  }
  function create(input: string): PersonRow {
    const name = clean(input), id = uuidV7(), now = nowIsoUtc()
    db.execute('INSERT INTO people (id, name, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, NULL)', [id, name, now, now])
    return requireFound(getById(id), 'Person', id)
  }
  function rename(id: string, input: string): PersonRow {
    db.execute('UPDATE people SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [clean(input, id), nowIsoUtc(), id])
    return requireFound(getById(id), 'Person', id)
  }

  /** Everything between you and each person, newest first. */
  function activity(personId?: string): (PersonActivity & { person_id: string })[] {
    const rows = queryAll<{ id: string; date: string; description: string; currency: Currency; amount: number; kind: string; person_id: string }>(db, `
      SELECT id, expense_date AS date, description, currency, amount, 'for' AS kind, for_person_id AS person_id, created_at FROM expense_items WHERE deleted_at IS NULL AND for_person_id IS NOT NULL
      UNION ALL SELECT id, expense_date, description, currency, amount, 'by', paid_by_person_id, created_at FROM expense_items WHERE deleted_at IS NULL AND paid_by_person_id IS NOT NULL
      UNION ALL SELECT id, received_date, description, currency, amount, kind, person_id, created_at FROM money_in WHERE deleted_at IS NULL AND person_id IS NOT NULL
      ORDER BY date DESC, created_at DESC`)
    const what = { for: 'Recoverable expense', by: 'Third-party payment', repayment: 'Repayment', held: 'Advance' } as const
    return rows.filter(row => !personId || row.person_id === personId).map(row => ({
      key: row.kind + row.id, date: row.date, description: row.description, what: what[row.kind as keyof typeof what], currency: row.currency,
      change: row.kind === 'for' ? row.amount : -row.amount, source: row.kind === 'for' || row.kind === 'by' ? 'expense' : 'money-in', sourceId: row.id, person_id: row.person_id,
    }))
  }
  /** Positive when the person owes you, negative when you owe them, for each currency. Nothing is converted, and a settled currency is left out. */
  function balances(expenses?: readonly ExpenseItemRow[], moneyIn?: readonly MoneyInRow[]): Map<string, CurrencyTotals> {
    const all = new Map<string, CurrencyTotals>()
    const rows = expenses && moneyIn ? [
      ...expenses.flatMap(row => {
        const person_id = row.for_person_id ?? row.paid_by_person_id
        return person_id ? [{ person_id, currency: row.currency, change: row.for_person_id ? row.amount : -row.amount }] : []
      }),
      ...moneyIn.flatMap(row => row.person_id ? [{ person_id: row.person_id, currency: row.currency, change: -row.amount }] : []),
    ] : activity()
    for (const row of rows) {
      const totals = all.get(row.person_id) ?? {}
      totals[row.currency] = (totals[row.currency] ?? 0) + row.change
      all.set(row.person_id, totals)
    }
    for (const totals of all.values()) for (const currency of Object.keys(totals) as Currency[]) if (!totals[currency]) delete totals[currency]
    return all
  }

  return { list, getById, byName, create, rename, activity, balances,
    canDelete: (id: string) => canSoftDeleteById(db, 'people', id, REFERENCES),
    softDelete: (id: string) => softDeleteById(db, 'people', id, REFERENCES, 'This person has records, so they stay in your list.') }
}
