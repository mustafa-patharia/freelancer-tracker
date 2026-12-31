import { bankLedger, shortOf } from '../domain'
import type { DbClient } from './db'
import { isDay, requireFound } from './repositories/base'
import { listCashExpenses } from './repositories/cashExpenses'
import { createRepositories } from './repositories/index'
import type { AccountCheckRow } from './types'

/** What the tracker says an account held at the end of a day. A monthly total counts on the last day of its month. */
export function balanceOn(db: DbClient, bankId: string, date: string): number {
  const repos = createRepositories(db), bank = requireFound(repos.bankAccounts.getById(bankId), 'Account', bankId)
  return bankLedger(bank, repos.payments.list().filter(row => !row.date_received || row.date_received <= date),
    listCashExpenses(db).filter(row => row.date <= date), repos.bankTransfers.list().filter(row => row.transfer_date <= date)).balance
}

export interface CheckInput {
  bankId: string
  date: string
  /** What the bank says, or what you counted. */
  actual: number
  /** Records spending the tracker is missing as one personal expense, so both agree. */
  spend?: { description: string; category_id?: string | null }
}

/** Compares an account with the bank and keeps the result. Money that is missing from the tracker is never recorded as a negative expense. */
export function checkAccount(db: DbClient, input: CheckInput): Promise<AccountCheckRow> {
  return db.transaction(async tx => {
    const inside: DbClient = { ...db, execute: tx.execute, executeAsync: tx.executeAsync, transaction: run => run(tx) }
    const repos = createRepositories(inside)
    if (!isDay(input.date)) throw new Error('Enter a valid date.')
    if (!Number.isSafeInteger(input.actual)) throw new Error('Enter the balance the bank shows.')
    const tracker = balanceOn(inside, input.bankId, input.date), missing = tracker - input.actual
    let expense: string | null = null
    if (input.spend) {
      if (missing <= 0) throw new Error('There is no unrecorded spending to add.')
      // Later records may already have used this money, and no new record may take an account below zero.
      const now = balanceOn(inside, input.bankId, '9999-12-31')
      if (shortOf(now, missing)) throw new Error('Later records already use this money. Check the records after this date first.')
      expense = repos.expenseItems.create({ expense_date: input.date, description: input.spend.description, bank_account_id: input.bankId, amount: missing, kind: 'personal',
        project_id: null, cost_treatment: null, project_amount: null, category_id: input.spend.category_id ?? null }).id
    }
    return repos.accountChecks.create({ bank_account_id: input.bankId, check_date: input.date, tracker_balance: tracker, actual_balance: input.actual, expense_id: expense })
  })
}
