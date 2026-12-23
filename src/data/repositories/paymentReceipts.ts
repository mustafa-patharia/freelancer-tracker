import type { DbClient, DbExecutor } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { PaymentReceiptInput, PaymentReceiptRow } from '../types'
import { queryAll, queryOne } from './base'

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024
// Lists never load the file itself; only `data` does.
const COLUMNS = 'id, payment_id, file_name, mime_type, size, created_at, updated_at, deleted_at'

export function validateReceipt(receipt: Pick<PaymentReceiptInput, 'mime_type' | 'size'>) {
  if (receipt.mime_type !== 'application/pdf' && !receipt.mime_type.startsWith('image/')) throw new Error('Choose a PDF or an image.')
  if (receipt.size <= 0) throw new Error('This file is empty.')
  if (receipt.size > MAX_RECEIPT_BYTES) throw new Error('Choose a file smaller than 10 MB.')
}

/** Replaces the payment's receipt, or removes it. The old file is erased, not just hidden. */
export function saveReceipt(tx: DbExecutor, paymentId: string, receipt: PaymentReceiptInput | null) {
  if (receipt) {
    validateReceipt(receipt)
    if (!receipt.data || !receipt.file_name.trim()) throw new Error('This file could not be read.')
  }
  const now = nowIsoUtc()
  tx.execute(`UPDATE payment_receipts SET data = '', deleted_at = ?, updated_at = ? WHERE payment_id = ? AND deleted_at IS NULL`, [now, now, paymentId])
  if (receipt) {
    tx.execute(`INSERT INTO payment_receipts (id, payment_id, file_name, mime_type, size, data, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`, [uuidV7(), paymentId, receipt.file_name.trim(), receipt.mime_type, receipt.size, receipt.data, now, now])
  }
}

/** A receipt is supporting evidence, so it can change on a Received payment whose amounts are locked. */
export function createPaymentReceiptsRepository(db: DbClient) {
  function getByPayment(paymentId: string): PaymentReceiptRow | null {
    return queryOne<PaymentReceiptRow>(db, `SELECT ${COLUMNS} FROM payment_receipts WHERE payment_id = ? AND deleted_at IS NULL`, [paymentId])
  }
  function data(id: string): string | null {
    return queryAll<{ data: string }>(db, 'SELECT data FROM payment_receipts WHERE id = ? AND deleted_at IS NULL', [id])[0]?.data ?? null
  }
  async function save(paymentId: string, receipt: PaymentReceiptInput | null): Promise<void> {
    await db.transaction(async tx => {
      if (!queryOne(tx, 'SELECT id FROM payments WHERE id = ? AND deleted_at IS NULL', [paymentId])) throw new Error('Payment not found.')
      saveReceipt(tx, paymentId, receipt)
    })
  }
  return { getByPayment, data, save }
}
