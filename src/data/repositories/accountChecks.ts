import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { AccountCheckRow } from '../types'
import { queryAll, queryOne, requireFound, softDeleteById } from './base'

/** Each time an account was compared with the bank: what the tracker said, and what the bank said. */
export function createAccountChecksRepository(db: DbClient) {
  const getById = (id: string) => queryOne<AccountCheckRow>(db, 'SELECT * FROM account_checks WHERE id = ? AND deleted_at IS NULL', [id])
  function list(bankId: string) {
    return queryAll<AccountCheckRow>(db, 'SELECT * FROM account_checks WHERE bank_account_id = ? AND deleted_at IS NULL ORDER BY check_date DESC, created_at DESC', [bankId])
  }
  function create(input: Pick<AccountCheckRow, 'bank_account_id' | 'check_date' | 'tracker_balance' | 'actual_balance' | 'expense_id'>): AccountCheckRow {
    const id = uuidV7(), now = nowIsoUtc()
    db.execute(`INSERT INTO account_checks (id, bank_account_id, check_date, tracker_balance, actual_balance, expense_id, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`, [id, input.bank_account_id, input.check_date, input.tracker_balance, input.actual_balance, input.expense_id, now, now])
    return requireFound(getById(id), 'Account check', id)
  }
  return { list, getById, create, softDelete: (id: string) => softDeleteById(db, 'account_checks', id) }
}
