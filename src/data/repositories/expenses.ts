import type { Currency } from '../../domain/index'
import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { ExpenseRow, UpsertExpenseInput } from '../types'
import { createBankAccountsRepository } from './bankAccounts'
import { queryAll, queryOne, requireFound, softDeleteById } from './base'

export function createExpensesRepository(db: DbClient) {
  function list(): ExpenseRow[] {
    return queryAll<ExpenseRow>(
      db,
      'SELECT * FROM expenses WHERE deleted_at IS NULL ORDER BY month DESC, currency',
    )
  }

  function getById(id: string): ExpenseRow | null {
    return queryOne<ExpenseRow>(
      db,
      'SELECT * FROM expenses WHERE id = ? AND deleted_at IS NULL',
      [id],
    )
  }

  /** A month holds one expense row per currency. */
  function getByMonth(month: string, currency: Currency, bankId: string | null = null): ExpenseRow | null {
    return queryOne<ExpenseRow>(
      db,
      'SELECT * FROM expenses WHERE month = ? AND currency = ? AND bank_account_id IS ? AND deleted_at IS NULL',
      [month, currency, bankId],
    )
  }

  function validate(input: UpsertExpenseInput, id?: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)) throw new Error('Enter a valid month in YYYY-MM format.')
    if (![input.personal, input.business].every(amount => Number.isSafeInteger(amount) && amount >= 0)) throw new Error('Enter non-negative expense amounts.')
    if (input.bank_account_id) {
      const bank = createBankAccountsRepository(db).getById(input.bank_account_id)
      if (!bank || bank.currency !== input.currency) throw new Error('Choose a bank in the expense currency.')
    }
    const duplicate = getByMonth(input.month, input.currency, input.bank_account_id ?? null)
    if (duplicate && duplicate.id !== id) throw new Error('Expenses already exist for this month and account.')
  }

  function create(input: UpsertExpenseInput): ExpenseRow {
    validate(input)
    const id = uuidV7()
    const now = nowIsoUtc()
    db.execute(
      `INSERT INTO expenses (
        id, month, currency, personal, business, bank_account_id, notes, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [id, input.month, input.currency, input.personal, input.business, input.bank_account_id ?? null, input.notes ?? null, now, now],
    )
    return requireFound(getById(id), 'Expense', id)
  }

  function update(id: string, patch: Partial<UpsertExpenseInput>): ExpenseRow {
    const existing = requireFound(getById(id), 'Expense', id)
    const next = { ...existing, ...patch }
    validate(next, id)
    const now = nowIsoUtc()
    db.execute(
      `UPDATE expenses SET
        month = ?,
        currency = ?,
        personal = ?,
        business = ?,
        bank_account_id = ?,
        notes = ?,
        updated_at = ?
      WHERE id = ? AND deleted_at IS NULL`,
      [
        patch.month ?? existing.month,
        patch.currency ?? existing.currency,
        patch.personal ?? existing.personal,
        patch.business ?? existing.business,
        patch.bank_account_id !== undefined ? patch.bank_account_id : existing.bank_account_id,
        patch.notes !== undefined ? patch.notes : existing.notes,
        now,
        id,
      ],
    )
    return requireFound(getById(id), 'Expense', id)
  }

  function upsertByMonth(input: UpsertExpenseInput): ExpenseRow {
    const existing = getByMonth(input.month, input.currency, input.bank_account_id ?? null)
    if (existing) {
      return update(existing.id, input)
    }
    return create(input)
  }

  function softDelete(id: string): boolean {
    return softDeleteById(db, 'expenses', id)
  }

  return { list, getById, getByMonth, create, update, upsertByMonth, softDelete }
}
