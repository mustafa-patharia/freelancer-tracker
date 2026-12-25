import { bankLedger } from '../domain'
import type { DbClient } from './db'
import { listCashExpenses } from './repositories/cashExpenses'
import { createRepositories, type Repositories } from './repositories/index'

/** What every account holds now, by its id. */
export function accountBalances(db: DbClient, repos: Repositories): Map<string, number> {
  const payments = repos.payments.list(), expenses = listCashExpenses(db), transfers = repos.bankTransfers.list()
  return new Map(repos.bankAccounts.list().map(bank => [bank.id, bankLedger(bank, payments, expenses, transfers).balance]))
}

export interface Cover {
  from_bank_id: string
  to_bank_id: string
  date: string
  /** What the paying account is short of, in its currency. */
  missing: number
  /** What leaves the covering account, in its own currency. */
  sent_amount: number
  notes: string
}

/** Another account first moves in what the paying account is short of, then `save` records the expense, bill payment or transfer.
 * Both are saved together or not at all, so `save` must use the repositories it is given. */
export function saveCovered<T>(db: DbClient, cover: Cover, save: (repos: Repositories) => T | Promise<T>): Promise<T> {
  return db.transaction(async tx => {
    // A save that opens its own transaction joins this one.
    const repos = createRepositories({ ...db, execute: tx.execute, executeAsync: tx.executeAsync, transaction: run => run(tx) })
    const covering = repos.bankTransfers.create({ transfer_date: cover.date, from_bank_id: cover.from_bank_id, to_bank_id: cover.to_bank_id,
      sent_amount: cover.sent_amount, exchange_rate: cover.missing / cover.sent_amount, rate_source: 'manual', notes: cover.notes })
    if (covering.received_amount !== cover.missing) throw new Error('The covering amount does not match what is missing.')
    return save(repos)
  })
}
