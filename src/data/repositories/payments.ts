import {
  calculatePaymentSnapshot,
  calculateService,
  paymentCredit,
  receiptBalanceIn,
  validateInvoicePayment,
  validatePayment,
} from '../../domain/index'
import type { BilledService, Payment, PaymentSnapshot } from '../../domain/index'
import type { DbClient, DbExecutor } from '../db'
import { nextCode, nowIsoUtc, uuidV7 } from '../ids'
import type {
  BankAccountRow,
  CreatePaymentInput,
  InvoiceRow,
  PaymentRow,
  ProjectRow,
  ServiceRow,
  ServiceTimeLogRow,
} from '../types'
import { queryAll, queryOne, requireFound } from './base'
import { saveReceipt } from './paymentReceipts'

// Columns the app no longer reads (rates, home amounts, credit override) stay in the table, unused.
const COLUMNS = `id, code, invoice_id, date_received, payer, bank_account_id, amount, status, currency,
  settled_invoice_ccy, project_credit, bonus_amount, tds_amount, extra_payment_note, reverses_payment_id, voided_at, void_reason, created_at, updated_at, deleted_at`

function paymentsWhere(executor: DbExecutor, where: string, params: (string | number)[]): PaymentRow[] {
  return queryAll<PaymentRow>(executor, `SELECT ${COLUMNS} FROM payments WHERE ${where}`, params)
}

function paymentById(executor: DbExecutor, id: string): PaymentRow | null {
  return paymentsWhere(executor, 'id = ? AND deleted_at IS NULL', [id])[0] ?? null
}

function getInvoiceForPayment(executor: DbExecutor, invoiceId: string): InvoiceRow {
  const row = queryOne<Omit<InvoiceRow, 'service_ids'>>(
    executor,
    'SELECT * FROM invoices WHERE id = ? AND deleted_at IS NULL',
    [invoiceId],
  )
  const invoice = requireFound(row, 'Invoice', invoiceId)
  const links = queryAll<{ service_id: string }>(
    executor,
    'SELECT service_id FROM invoice_services WHERE invoice_id = ? AND deleted_at IS NULL',
    [invoiceId],
  )
  return { ...invoice, service_ids: links.map((l) => l.service_id) }
}

function buildSnapshotAndValidate(
  executor: DbExecutor,
  candidate: Payment,
  note?: string | null,
): PaymentSnapshot & { bonus_amount: number | null; extra_payment_note: string | null } {
  const invoice = getInvoiceForPayment(executor, candidate.invoice_id)
  const bank = requireFound(
    queryOne<BankAccountRow>(
      executor,
      'SELECT * FROM bank_accounts WHERE id = ? AND deleted_at IS NULL',
      [candidate.bank_account_id],
    ),
    'BankAccount',
    candidate.bank_account_id,
  )

  const project =
    invoice.project_id == null
      ? null
      : queryOne<Pick<ProjectRow, 'id' | 'contract_currency'>>(
          executor,
          'SELECT id, contract_currency FROM projects WHERE id = ? AND deleted_at IS NULL',
          [invoice.project_id],
        )

  const billedServices: BilledService[] = []
  if (invoice.service_ids.length > 0) {
    const placeholders = invoice.service_ids.map(() => '?').join(',')
    const services = queryAll<ServiceRow>(
      executor,
      `SELECT * FROM services WHERE deleted_at IS NULL AND id IN (${placeholders})`,
      [...invoice.service_ids],
    )
    const logs = queryAll<ServiceTimeLogRow>(
      executor,
      `SELECT * FROM service_time_logs WHERE deleted_at IS NULL AND service_id IN (${placeholders})`,
      [...invoice.service_ids],
    )
    for (const service of services) {
      const calc = calculateService(service, logs)
      billedServices.push({
        id: service.id,
        currency: service.currency,
        amount: calc.amount,
      })
    }
  }

  const payments = paymentsWhere(executor, 'invoice_id = ? AND id <> ? AND deleted_at IS NULL', [invoice.id, candidate.id])
  const received = candidate.status === 'Received'
  // Money that has arrived is always recorded. Nothing more can be expected on a paid invoice.
  const invoiceErrors = received ? [] : validateInvoicePayment(invoice, payments)
  if (invoiceErrors.length > 0) throw new Error(invoiceErrors[0])
  const expected = received ? receiptBalanceIn(invoice, payments, bank.currency) : null
  const tds = candidate.tds_amount ?? 0
  if (!Number.isSafeInteger(tds) || tds < 0) throw new Error('Enter a positive TDS amount.')
  if (tds && !received) throw new Error('Record TDS when the payment is received.')
  if (tds && bank.currency !== 'INR') throw new Error('TDS is recorded on payments in INR.')
  if (expected !== null && tds > expected) throw new Error('TDS cannot be more than the invoice balance.')
  const bonus_amount = expected === null ? null : Math.max(0, candidate.amount + tds - expected) || null

  const snapshot = calculatePaymentSnapshot({ ...candidate, bonus_amount }, {
    invoice,
    bank_currency: bank.currency,
    project,
    services: billedServices,
    payments,
  })

  const validation = validatePayment({
    date_received: candidate.date_received,
    invoice_id: candidate.invoice_id,
    bank_currency: bank.currency,
    invoice,
    amount: candidate.amount,
    status: candidate.status,
  })
  const messages = [validation.data_check, validation.invoice_check].filter(Boolean)
  if (messages.length > 0) {
    throw new Error(messages.join(' '))
  }

  return { ...snapshot, bonus_amount, extra_payment_note: bonus_amount ? note?.trim() || null : null }
}

export function createPaymentsRepository(db: DbClient) {
  function list(): PaymentRow[] {
    return paymentsWhere(db, 'deleted_at IS NULL ORDER BY created_at DESC, code DESC', [])
  }

  function listByInvoice(invoiceId: string): PaymentRow[] {
    return paymentsWhere(db, 'invoice_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, code ASC', [invoiceId])
  }

  function getById(id: string): PaymentRow | null {
    return paymentById(db, id)
  }

  async function create(input: CreatePaymentInput): Promise<PaymentRow> {
    return db.transaction(async (tx) => {
      const id = uuidV7()
      const code = input.code ?? nextCode(tx, 'payments', 'PAY-', 4)
      const now = nowIsoUtc()

      const candidate: Payment = {
        id,
        code,
        invoice_id: input.invoice_id,
        date_received: input.date_received ?? null,
        payer: input.payer ?? null,
        bank_account_id: input.bank_account_id,
        amount: input.amount,
        status: input.status,
        tds_amount: input.tds_amount || null,
        reverses_payment_id: null,
      }

      const snapshot = buildSnapshotAndValidate(tx, candidate, input.extra_payment_note)
      const persistSnapshot = candidate.status === 'Received'

      tx.execute(
        `INSERT INTO payments (
          id, code, invoice_id, date_received, payer, bank_account_id, amount, status, currency,
          settled_invoice_ccy, project_credit, bonus_amount, tds_amount, extra_payment_note, reverses_payment_id,
          voided_at, void_reason, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, NULL)`,
        [
          candidate.id,
          candidate.code,
          candidate.invoice_id,
          candidate.date_received,
          candidate.payer,
          candidate.bank_account_id,
          candidate.amount,
          candidate.status,
          snapshot.currency,
          persistSnapshot ? snapshot.settled_invoice_ccy : null,
          persistSnapshot ? snapshot.project_credit : null,
          snapshot.bonus_amount,
          candidate.tds_amount ?? null,
          snapshot.extra_payment_note,
          now,
          now,
        ],
      )

      if (input.receipt) saveReceipt(tx, id, input.receipt)
      return requireFound(paymentById(tx, id), 'Payment', id)
    })
  }

  async function update(
    id: string,
    patch: Partial<Omit<CreatePaymentInput, 'invoice_id' | 'code'>>,
  ): Promise<PaymentRow> {
    return db.transaction(async (tx) => {
      const existing = requireFound(paymentById(tx, id), 'Payment', id)

      if (existing.status === 'Received') {
        throw new Error('Received payments are immutable and cannot be updated.')
      }

      const now = nowIsoUtc()
      const candidate: Payment = {
        id: existing.id,
        code: existing.code,
        invoice_id: existing.invoice_id,
        date_received:
          patch.date_received !== undefined ? patch.date_received : existing.date_received,
        payer: patch.payer !== undefined ? patch.payer : existing.payer,
        bank_account_id: patch.bank_account_id ?? existing.bank_account_id,
        amount: patch.amount ?? existing.amount,
        status: patch.status ?? existing.status,
        tds_amount: patch.tds_amount || null,
        reverses_payment_id: existing.reverses_payment_id ?? null,
      }

      const snapshot = buildSnapshotAndValidate(tx, candidate, patch.extra_payment_note)
      const persistSnapshot = candidate.status === 'Received'

      tx.execute(
        `UPDATE payments SET
          date_received = ?,
          payer = ?,
          bank_account_id = ?,
          amount = ?,
          status = ?,
          currency = ?,
          settled_invoice_ccy = ?,
          project_credit = ?,
          bonus_amount = ?,
          tds_amount = ?,
          extra_payment_note = ?,
          updated_at = ?
        WHERE id = ? AND deleted_at IS NULL`,
        [
          candidate.date_received,
          candidate.payer,
          candidate.bank_account_id,
          candidate.amount,
          candidate.status,
          snapshot.currency,
          persistSnapshot ? snapshot.settled_invoice_ccy : null,
          persistSnapshot ? snapshot.project_credit : null,
          snapshot.bonus_amount,
          candidate.tds_amount ?? null,
          snapshot.extra_payment_note,
          now,
          id,
        ],
      )

      if (patch.receipt !== undefined) saveReceipt(tx, id, patch.receipt)
      return requireFound(paymentById(tx, id), 'Payment', id)
    })
  }

  function softDelete(id: string): boolean {
    const existing = requireFound(getById(id), 'Payment', id)
    if (existing.status === 'Received') {
      throw new Error('Received payments are immutable and cannot be deleted.')
    }
    saveReceipt(db, id, null)
    const now = nowIsoUtc()
    const result = db.execute(
      'UPDATE payments SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
      [now, now, id],
    )
    return (result.rowsAffected ?? 0) > 0
  }

  async function voidPayment(
    paymentId: string,
    reason: string,
  ): Promise<{ original: PaymentRow; reversal: PaymentRow }> {
    const trimmedReason = reason.trim()
    if (!trimmedReason) {
      throw new Error('Void reason is required.')
    }

    return db.transaction(async (tx) => {
      const original = requireFound(paymentById(tx, paymentId), 'Payment', paymentId)

      if (original.status !== 'Received') {
        throw new Error('Only Received payments can be voided.')
      }
      if (original.reverses_payment_id != null) {
        throw new Error('Reversal payments cannot be voided.')
      }
      if (original.voided_at != null) {
        throw new Error('Payment is already voided.')
      }

      const now = nowIsoUtc()
      tx.execute(
        `UPDATE payments SET voided_at = ?, void_reason = ?, updated_at = ? WHERE id = ?`,
        [now, trimmedReason, now, original.id],
      )

      const reversalId = uuidV7()
      const reversalCode = nextCode(tx, 'payments', 'PAY-', 4)
      const negate = (value: number | null | undefined): number | null =>
        value == null ? null : value === 0 ? 0 : -value

      tx.execute(
        `INSERT INTO payments (
          id, code, invoice_id, date_received, payer, bank_account_id, amount, status, currency,
          settled_invoice_ccy, project_credit, bonus_amount, tds_amount, reverses_payment_id,
          voided_at, void_reason, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Received', ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, NULL)`,
        [
          reversalId,
          reversalCode,
          original.invoice_id,
          original.date_received,
          original.payer,
          original.bank_account_id,
          -original.amount,
          original.currency,
          negate(original.settled_invoice_ccy),
          negate(original.project_credit),
          negate(original.bonus_amount),
          negate(original.tds_amount),
          original.id,
          now,
          now,
        ],
      )

      if (paymentCredit(original) !== original.bonus_amount) tx.execute(
        'UPDATE invoices SET short_pay_approved_at = NULL, short_pay_amount = NULL, updated_at = ? WHERE id = ?',
        [now, original.invoice_id],
      )

      const updatedOriginal = requireFound(paymentById(tx, original.id), 'Payment', original.id)
      const reversal = requireFound(paymentById(tx, reversalId), 'Payment', reversalId)

      return { original: updatedOriginal, reversal }
    })
  }

  return {
    list,
    listByInvoice,
    getById,
    create,
    update,
    softDelete,
    void: voidPayment,
  }
}
