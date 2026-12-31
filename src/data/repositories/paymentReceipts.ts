import type { DbClient, DbExecutor } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { ExpenseReceiptRow, PaymentReceiptInput, PaymentReceiptRow } from '../types'
import { queryOne } from './base'

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024
// Lists never load the file itself; only `data` does.
const COLUMNS = 'id, file_name, mime_type, size, created_at, updated_at, deleted_at'

export function validateReceipt(receipt: Pick<PaymentReceiptInput, 'mime_type' | 'size'>) {
  if (receipt.mime_type !== 'application/pdf' && !receipt.mime_type.startsWith('image/')) throw new Error('Choose a PDF or an image.')
  if (receipt.size <= 0) throw new Error('This file is empty.')
  if (receipt.size > MAX_RECEIPT_BYTES) throw new Error('Choose a file smaller than 10 MB.')
}

/** Replaces the payment's receipt, or removes it. The old file is erased, not just hidden. */
export function saveReceipt(tx: DbExecutor, paymentId: string, receipt: PaymentReceiptInput | null, table: 'payment_receipts' | 'expense_receipts' = 'payment_receipts') {
  const link = table === 'payment_receipts' ? 'payment_id' : 'expense_id'
  if (receipt) {
    validateReceipt(receipt)
    if (!receipt.data || !receipt.file_name.trim()) throw new Error('This file could not be read.')
  }
  const now = nowIsoUtc()
  tx.execute(`UPDATE ${table} SET data = '', deleted_at = ?, updated_at = MAX(?, COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds'), updated_at)) WHERE ${link} = ? AND deleted_at IS NULL`, [now, now, paymentId])
  if (receipt) {
    tx.execute(`INSERT INTO ${table} (id, ${link}, file_name, mime_type, size, data, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`, [uuidV7(), paymentId, receipt.file_name.trim(), receipt.mime_type, receipt.size, receipt.data, now, now])
  }
}

function createReceiptsRepository<Row extends object>(db: DbClient, table: 'payment_receipts' | 'expense_receipts') {
  const payment = table === 'payment_receipts'
  const parent = payment ? 'payments' : 'expense_items'
  const link = payment ? 'payment_id' : 'expense_id'
  function get(parentId: string): Row | null {
    return queryOne<Row>(db, `SELECT ${link}, ${COLUMNS} FROM ${table} WHERE ${link} = ? AND deleted_at IS NULL`, [parentId])
  }
  function data(id: string): string | null {
    return queryOne<{ data: string }>(db, `SELECT data FROM ${table} WHERE id = ? AND deleted_at IS NULL`, [id])?.data ?? null
  }
  async function save(parentId: string, receipt: PaymentReceiptInput | null): Promise<void> {
    await db.transaction(async tx => {
      if (!queryOne(tx, `SELECT id FROM ${parent} WHERE id = ? AND deleted_at IS NULL`, [parentId])) throw new Error(payment ? 'Payment not found.' : 'Expense not found.')
      saveReceipt(tx, parentId, receipt, table)
    })
  }
  return { get, data, save }
}

export function createPaymentReceiptsRepository(db: DbClient) {
  const { get: getByPayment, ...rest } = createReceiptsRepository<PaymentReceiptRow>(db, 'payment_receipts')
  return { getByPayment, ...rest }
}

export function createExpenseReceiptsRepository(db: DbClient) {
  const { get: getByExpense, ...rest } = createReceiptsRepository<ExpenseReceiptRow>(db, 'expense_receipts')
  return { getByExpense, ...rest }
}
