import type { DbClient } from '../db'
import { nextCode, nowIsoUtc, uuidV7 } from '../ids'
import type { BankAccountRow, CreateBankAccountInput } from '../types'
import { canSoftDeleteById, queryAll, queryOne, requireFound, softDeleteById } from './base'
import { getLegacyOpeningBalance, openingSavingsKey } from './settings'

const REFERENCES = [['invoices', 'pay_to_bank_id'], ['payments', 'bank_account_id'], ['expenses', 'bank_account_id'], ['bill_payments', 'bank_account_id'], ['expense_items', 'bank_account_id'], ['bank_transfers', 'from_bank_id'], ['bank_transfers', 'to_bank_id'], ['money_in', 'bank_account_id'], ['account_checks', 'bank_account_id']] as const

/** A bank account needs a holder and a bank; cash only needs a name, which stands in for both. */
function names(kind: BankAccountRow['kind'], holderInput: string, nameInput: string) {
  const bankName = nameInput.trim(), holder = kind === 'cash' ? bankName : holderInput.trim()
  if (kind === 'cash' && !bankName) throw new Error('Enter a name for this cash.')
  if (!holder) throw new Error('Account holder is required.')
  if (!bankName) throw new Error('Bank name is required.')
  return { holder, bankName }
}

export function createBankAccountsRepository(db: DbClient) {
  function list(): BankAccountRow[] {
    return queryAll<BankAccountRow>(
      db,
      'SELECT * FROM bank_accounts WHERE deleted_at IS NULL ORDER BY code ASC',
    )
  }

  function getById(id: string): BankAccountRow | null {
    return queryOne<BankAccountRow>(
      db,
      'SELECT * FROM bank_accounts WHERE id = ? AND deleted_at IS NULL',
      [id],
    )
  }

  function create(input: CreateBankAccountInput): BankAccountRow {
    const kind = input.kind ?? 'bank', cash = kind === 'cash'
    const { holder, bankName } = names(kind, input.holder ?? '', input.bank_name)
    if (!Number.isSafeInteger(input.opening_balance ?? 0)) throw new Error('Invalid opening balance.')
    const id = uuidV7()
    const code = input.code ?? nextCode(db, 'bank_accounts', cash ? 'CSH-' : 'BNK-', 0)
    const now = nowIsoUtc()

    db.execute(
      `INSERT INTO bank_accounts (
        id, code, currency, holder, bank_name, account_number,
        ifsc_swift, iban, upi_id, nickname, opening_balance, show_on_dashboard,
        kind, use_for_expenses, receive_payments, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        id,
        code,
        input.currency,
        holder,
        bankName,
        cash ? null : input.account_number ?? null,
        cash ? null : input.ifsc_swift ?? null,
        cash ? null : input.iban ?? null,
        cash ? null : input.upi_id ?? null,
        cash ? null : input.nickname ?? null,
        input.opening_balance ?? 0,
        input.show_on_dashboard ?? 1,
        kind,
        input.use_for_expenses ?? 1,
        input.receive_payments ?? 1,
        now,
        now,
      ],
    )
    return requireFound(getById(id), 'BankAccount', id)
  }

  /** An account stays bank or cash once it is created. */
  function update(id: string, patch: Partial<Omit<CreateBankAccountInput, 'kind'>>): BankAccountRow {
    const existing = requireFound(getById(id), 'BankAccount', id)
    const { holder, bankName } = names(existing.kind, patch.holder ?? existing.holder, patch.bank_name ?? existing.bank_name)
    if (!Number.isSafeInteger(patch.opening_balance ?? existing.opening_balance)) throw new Error('Invalid opening balance.')
    if (patch.currency && patch.currency !== existing.currency && (!canDelete(id) || existing.opening_balance !== 0)) {
      throw new Error('Currency cannot be changed after this account has financial activity or an opening balance.')
    }
    const now = nowIsoUtc()

    db.execute(
      `UPDATE bank_accounts SET
        currency = ?,
        holder = ?,
        bank_name = ?,
        account_number = ?,
        ifsc_swift = ?,
        iban = ?,
        upi_id = ?,
        nickname = ?,
        opening_balance = ?,
        show_on_dashboard = ?,
        use_for_expenses = ?,
        receive_payments = ?,
        updated_at = ?
      WHERE id = ? AND deleted_at IS NULL`,
      [
        patch.currency ?? existing.currency,
        holder,
        bankName,
        patch.account_number !== undefined ? patch.account_number : existing.account_number,
        patch.ifsc_swift !== undefined ? patch.ifsc_swift : existing.ifsc_swift,
        patch.iban !== undefined ? patch.iban : existing.iban,
        patch.upi_id !== undefined ? patch.upi_id : existing.upi_id,
        patch.nickname !== undefined ? patch.nickname : existing.nickname,
        patch.opening_balance ?? existing.opening_balance,
        patch.show_on_dashboard ?? existing.show_on_dashboard,
        patch.use_for_expenses ?? existing.use_for_expenses,
        patch.receive_payments ?? existing.receive_payments,
        now,
        id,
      ],
    )
    return requireFound(getById(id), 'BankAccount', id)
  }

  /** Assign existing legacy money, not a new receipt. The amount is a positive magnitude. */
  async function allocateLegacyOpening(id: string, amount: number): Promise<BankAccountRow> {
    return db.transaction(async (tx) => {
      const bank = requireFound(queryOne<BankAccountRow>(tx,
        'SELECT * FROM bank_accounts WHERE id = ? AND deleted_at IS NULL', [id]), 'BankAccount', id)
      const remaining = getLegacyOpeningBalance(tx, bank.currency)
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > Math.abs(remaining)) {
        throw new Error('Enter an amount within the remaining unallocated opening balance for this currency.')
      }
      const signedAmount = Math.sign(remaining) * amount
      const opening = bank.opening_balance + signedAmount
      if (!Number.isSafeInteger(opening)) throw new Error('Invalid opening balance.')
      const now = nowIsoUtc()
      tx.execute('UPDATE bank_accounts SET opening_balance = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
        [opening, now, id])
      tx.execute('UPDATE settings SET value = ?, updated_at = ? WHERE key = ? AND deleted_at IS NULL',
        [String(remaining - signedAmount), now, openingSavingsKey(bank.currency)])
      return requireFound(queryOne<BankAccountRow>(tx,
        'SELECT * FROM bank_accounts WHERE id = ? AND deleted_at IS NULL', [id]), 'BankAccount', id)
    })
  }

  function canDelete(id: string) {
    return getById(id)?.opening_balance === 0 && canSoftDeleteById(db, 'bank_accounts', id, REFERENCES)
  }

  function softDelete(id: string): boolean {
    if (getById(id)?.opening_balance) throw new Error('Clear the opening balance before removing this account.')
    return softDeleteById(db, 'bank_accounts', id, REFERENCES, 'This account is used by an invoice or payment, expense, or transfer.')
  }

  return { list, getById, create, update, allocateLegacyOpening, canDelete, softDelete }
}
