import { CURRENCIES, purchaseGstValues } from '../../domain'
import type { DbClient, DbExecutor } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { BankAccountRow, BillPaymentRow, CreateBillPaymentInput, CreateVendorBillInput, PurchaseGst, TradeOrderRow, VendorBillRow } from '../types'
import { queryAll, queryOne, requireFound, softDeleteById } from './base'

function validDate(date: string) {
  const parsed = new Date(date + 'T00:00:00Z')
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}
function billById(executor: DbExecutor, id: string) {
  return queryOne<VendorBillRow>(executor, 'SELECT * FROM vendor_bills WHERE id = ? AND deleted_at IS NULL', [id])
}
function paid(executor: DbExecutor, id: string) {
  return queryOne<{ total: number }>(executor, 'SELECT COALESCE(SUM(amount), 0) AS total FROM bill_payments WHERE bill_id = ? AND deleted_at IS NULL', [id])?.total ?? 0
}

/** The device's own calendar day: UTC is still yesterday in the early morning in India and the Gulf. */
function localToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function createPayablesRepository(db: DbClient) {
  const list = () => queryAll<VendorBillRow>(db, 'SELECT * FROM vendor_bills WHERE deleted_at IS NULL ORDER BY bill_date DESC, created_at DESC')
  const listByOrder = (id: string) => queryAll<VendorBillRow>(db, 'SELECT * FROM vendor_bills WHERE purchase_order_id = ? AND deleted_at IS NULL ORDER BY bill_date DESC, created_at DESC', [id])
  const listPayments = () => queryAll<BillPaymentRow>(db, 'SELECT * FROM bill_payments WHERE deleted_at IS NULL ORDER BY payment_date DESC')
  function create(input: CreateVendorBillInput) {
    if (!input.vendor.trim() || !input.description.trim()) throw new Error('Vendor and description are required.')
    if (!validDate(input.bill_date) || (input.due_date && (!validDate(input.due_date) || input.due_date < input.bill_date))) throw new Error('Enter valid bill and due dates.')
    if (!CURRENCIES.includes(input.currency) || !Number.isSafeInteger(input.amount) || input.amount <= 0) throw new Error('Enter a valid bill amount and currency.')
    if (input.kind !== 'business' && input.kind !== 'personal') throw new Error('Choose an expense type.')
    if (input.purchase_order_id) {
      const order = queryOne<Pick<TradeOrderRow, 'kind' | 'status' | 'supplier' | 'currency'>>(db,
        'SELECT kind, status, supplier, currency FROM trade_orders WHERE id = ? AND deleted_at IS NULL', [input.purchase_order_id])
      if (!order || order.kind !== 'purchase' || !['Confirmed', 'Completed'].includes(order.status)) throw new Error('Choose a confirmed purchase order.')
      if (input.kind !== 'business' || input.vendor.trim() !== order.supplier || input.currency !== order.currency) throw new Error('Use the supplier and currency from the purchase order.')
    }
    const gst = purchaseGstValues(input, input.amount)
    const id = uuidV7(), now = nowIsoUtc()
    db.execute(`INSERT INTO vendor_bills (id, vendor, description, bill_date, due_date, currency, amount, kind, purchase_order_id, gst_amount, vendor_gstin, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`, [id, input.vendor.trim(), input.description.trim(), input.bill_date,
      input.due_date, input.currency, input.amount, input.kind, input.purchase_order_id || null, gst.gst_amount, gst.vendor_gstin, now, now])
    return requireFound(billById(db, id), 'Bill', id)
  }
  /** GST is part of the bill's amount, so it can be filled in later without changing what is owed. */
  function setGst(id: string, input: PurchaseGst) {
    const bill = requireFound(billById(db, id), 'Bill', id), gst = purchaseGstValues(input, bill.amount)
    db.execute('UPDATE vendor_bills SET gst_amount = ?, vendor_gstin = ?, updated_at = ? WHERE id = ?', [gst.gst_amount, gst.vendor_gstin, nowIsoUtc(), id])
    return requireFound(billById(db, id), 'Bill', id)
  }
  async function pay(input: CreateBillPaymentInput) {
    return db.transaction(async tx => {
      const bill = requireFound(billById(tx, input.bill_id), 'Bill', input.bill_id)
      const bank = requireFound(queryOne<BankAccountRow>(tx, 'SELECT * FROM bank_accounts WHERE id = ? AND deleted_at IS NULL', [input.bank_account_id]), 'Bank', input.bank_account_id)
      if (bank.currency !== bill.currency) throw new Error('Choose a bank with the same currency as the bill.')
      if (!validDate(input.payment_date) || input.payment_date < bill.bill_date) throw new Error('Payment date must be on or after the bill date.')
      if (input.payment_date > localToday()) throw new Error('Payment date cannot be in the future.')
      if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > bill.amount - paid(tx, bill.id)) {
        throw new Error('Payment must be positive and cannot exceed the outstanding bill amount.')
      }
      const id = uuidV7(), now = nowIsoUtc()
      tx.execute(`INSERT INTO bill_payments (id, bill_id, bank_account_id, payment_date, amount, currency, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`, [id, bill.id, bank.id, input.payment_date, input.amount, bank.currency, now, now])
      return requireFound(queryOne<BillPaymentRow>(tx, 'SELECT * FROM bill_payments WHERE id = ?', [id]), 'Bill payment', id)
    })
  }
  async function removeBill(id: string) {
    return db.transaction(async tx => {
      if (paid(tx, id) > 0) throw new Error('Remove any incorrect payments before removing the bill.')
      return softDeleteById(tx, 'vendor_bills', id, [['bill_payments', 'bill_id']])
    })
  }
  return { list, listByOrder, listPayments, getById: (id: string) => billById(db, id), outstanding: (id: string) => {
    const bill = requireFound(billById(db, id), 'Bill', id)
    return bill.amount - paid(db, id)
  }, create, setGst, pay, removeBill, removePayment: (id: string) => softDeleteById(db, 'bill_payments', id) }
}
