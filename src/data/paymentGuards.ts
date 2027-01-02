import type { DbExecutor } from './db'

const GUARDS = ['trg_payments_received_immutable_update', 'trg_payments_received_immutable_delete', 'trg_payments_bonus_immutable', 'trg_payments_extra_note_immutable', 'trg_payments_tds_immutable'] as const

/** Lifts the locks on received payments while a backup or another phone's records are written, then puts back the same locks.
 * It must run inside a transaction, so a failure restores them too. */
export async function withoutPaymentGuards<Result>(tx: DbExecutor, action: () => Promise<Result>): Promise<Result> {
  const guards = GUARDS.map(name => {
    const sql = tx.execute<{ sql: string }>('SELECT sql FROM sqlite_master WHERE type=? AND name=?', ['trigger', name]).rows._array[0]?.sql
    if (!sql) throw new Error('Missing payment integrity guard.')
    tx.execute(`DROP TRIGGER "${name}"`)
    return sql
  })
  const result = await action()
  for (const sql of guards) tx.execute(sql)
  return result
}
