import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { BankAccountRow, CreateMoneyInput, ExpenseItemRow, MoneyInRow } from '../types'
import { isDay, queryAll, queryOne, requireFound, softDeleteById } from './base'

/** Money that reaches an account without an invoice. Only interest and other income count as income. */
export function createMoneyInRepository(db: DbClient) {
  const list = () => queryAll<MoneyInRow>(db, 'SELECT * FROM money_in WHERE deleted_at IS NULL ORDER BY received_date DESC, created_at DESC')
  const getById = (id: string) => queryOne<MoneyInRow>(db, 'SELECT * FROM money_in WHERE id = ? AND deleted_at IS NULL', [id])

  function checked(input: CreateMoneyInput, id?: string) {
    if (!isDay(input.received_date)) throw new Error('Enter a valid date.')
    if (!input.description.trim()) throw new Error('Enter what this money is.')
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new Error('Enter a positive amount.')
    if (!['refund', 'repayment', 'held', 'interest', 'other'].includes(input.kind)) throw new Error('Choose what kind of money this is.')
    const bank = requireFound(queryOne<BankAccountRow>(db, 'SELECT * FROM bank_accounts WHERE id = ? AND deleted_at IS NULL', [input.bank_account_id]), 'Account', input.bank_account_id)
    const personal = input.kind === 'repayment' || input.kind === 'held'
    if (personal && !input.person_id) throw new Error('Choose who gave you this money.')
    if (personal) requireFound(queryOne(db, 'SELECT id FROM people WHERE id = ? AND deleted_at IS NULL', [input.person_id!]), 'Person', input.person_id!)
    const expenseId = input.expense_id ?? null
    let refundOf = input.kind === 'refund' ? input.refund_of ?? 'personal' : null
    if (expenseId !== null) {
      if (input.kind !== 'refund') throw new Error('Only a refund can link to an expense.')
      const expense = requireFound(queryOne<ExpenseItemRow>(db, 'SELECT * FROM expense_items WHERE id = ? AND deleted_at IS NULL', [expenseId]), 'Expense', expenseId)
      if (expense.for_person_id) throw new Error('Record a repayment for a recoverable expense.')
      if (bank.currency !== expense.currency) throw new Error('Choose an account in the same currency as the expense.')
      if (input.received_date < expense.expense_date) throw new Error('Refund date must be on or after the expense date.')
      const refunded = queryOne<{ total: number }>(db, `SELECT COALESCE(SUM(amount), 0) AS total FROM money_in
        WHERE expense_id = ? AND deleted_at IS NULL AND id IS NOT ?`, [expenseId, id ?? null])!.total
      if (input.amount > expense.amount - refunded) throw new Error('Refunds cannot be more than the expense.')
      refundOf = expense.kind === 'personal' ? 'personal' : 'business'
    }
    return [input.received_date, input.description.trim(), bank.id, bank.currency, input.amount, input.kind,
      refundOf, personal ? input.person_id! : null, expenseId]
  }
  function create(input: CreateMoneyInput): MoneyInRow {
    const id = uuidV7(), now = nowIsoUtc()
    db.execute(`INSERT INTO money_in (id, received_date, description, bank_account_id, currency, amount, kind, refund_of, person_id, expense_id, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`, [id, ...checked(input), now, now])
    return requireFound(getById(id), 'Money in', id)
  }
  function update(id: string, input: CreateMoneyInput): MoneyInRow {
    requireFound(getById(id), 'Money in', id)
    db.execute(`UPDATE money_in SET received_date=?, description=?, bank_account_id=?, currency=?, amount=?, kind=?, refund_of=?, person_id=?, expense_id=?, updated_at=?
      WHERE id=? AND deleted_at IS NULL`, [...checked(input, id), nowIsoUtc(), id])
    return requireFound(getById(id), 'Money in', id)
  }
  return { list, getById, create, update, softDelete: (id: string) => softDeleteById(db, 'money_in', id) }
}
