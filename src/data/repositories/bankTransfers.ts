import { bankLedger, formatMoney, transferReceipt } from '../../domain'
import type { DbClient } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { BankTransferRow, CreateBankTransferInput } from '../types'
import { queryAll, queryOne, requireFound, softDeleteById } from './base'
import { createBankAccountsRepository } from './bankAccounts'
import { listCashExpenses } from './cashExpenses'
import { createPaymentsRepository } from './payments'

export function createBankTransfersRepository(db: DbClient) {
  function list() {
    return queryAll<BankTransferRow>(db, 'SELECT * FROM bank_transfers WHERE deleted_at IS NULL ORDER BY transfer_date DESC, created_at DESC')
  }

  function getById(id: string) {
    return queryOne<BankTransferRow>(db, 'SELECT * FROM bank_transfers WHERE id = ? AND deleted_at IS NULL', [id])
  }

  /** An account can only send what it holds. An import passes `unchecked`: its rows can be in any order, and it reports accounts that end below zero. */
  function create(input: CreateBankTransferInput, { unchecked = false } = {}): BankTransferRow {
    const banks = createBankAccountsRepository(db)
    const from = requireFound(banks.getById(input.from_bank_id), 'Source bank', input.from_bank_id)
    const to = requireFound(banks.getById(input.to_bank_id), 'Destination bank', input.to_bank_id)
    if (from.id === to.id) throw new Error('Choose two different accounts.')
    const date = new Date(input.transfer_date + 'T00:00:00Z')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.transfer_date) || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== input.transfer_date) throw new Error('Enter a valid transfer date.')
    const same = from.currency === to.currency
    if (!same && !['manual', 'api'].includes(input.rate_source)) throw new Error('Choose a manual or API rate.')
    if (!same && input.rate_source === 'api' && !input.rate_date) throw new Error('API rate date is required.')
    const rate = same ? 1 : input.exchange_rate
    const received = transferReceipt(input.sent_amount, rate)
    if (!unchecked) {
      const { balance } = bankLedger(from, createPaymentsRepository(db).list(), listCashExpenses(db), list())
      const name = from.nickname || from.bank_name
      if (balance <= 0) throw new Error(`${name} has no money to transfer. If that is wrong, check its opening balance.`)
      if (input.sent_amount > balance) throw new Error(`${name} has only ${formatMoney(balance, from.currency)}. Enter that amount or less.`)
    }
    const id = uuidV7()
    const now = nowIsoUtc()
    db.execute(`INSERT INTO bank_transfers (id, transfer_date, from_bank_id, to_bank_id, from_currency,
      to_currency, sent_amount, received_amount, exchange_rate, rate_source, rate_date, notes,
      created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [id, input.transfer_date, from.id, to.id, from.currency, to.currency, input.sent_amount, received,
        rate, same ? 'same_currency' : input.rate_source, !same && input.rate_source === 'api' ? input.rate_date! : null,
        input.notes?.trim() || null, now, now])
    return requireFound(getById(id), 'Transfer', id)
  }

  return { list, getById, create, softDelete: (id: string) => softDeleteById(db, 'bank_transfers', id) }
}
