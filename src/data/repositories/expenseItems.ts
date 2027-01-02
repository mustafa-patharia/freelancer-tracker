import { billableAmount } from '../../domain/projectCosts'
import { saveReceipt } from './paymentReceipts'
import { CURRENCIES, purchaseGstValues } from '../../domain/index'
import type { DbClient, DbExecutor } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { BankAccountRow, CreateExpenseItemInput, ExpenseItemRow, ProjectRow } from '../types'
import { queryAll, queryOne, requireFound, softDeleteById, isDay } from './base'

export function createExpenseItemsRepository(db: DbClient) {
  function list() { return queryAll<ExpenseItemRow>(db, 'SELECT * FROM expense_items WHERE deleted_at IS NULL ORDER BY expense_date DESC, created_at DESC') }
  function getById(id: string) { return queryOne<ExpenseItemRow>(db, 'SELECT * FROM expense_items WHERE id = ? AND deleted_at IS NULL', [id]) }
  function validate(input: CreateExpenseItemInput) {
    if (!isDay(input.expense_date)) throw new Error('Enter a valid expense date.')
    if (!input.description.trim()) throw new Error('Enter what you purchased.')
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new Error('Enter a positive expense amount.')
    if (!['freelance', 'project', 'personal'].includes(input.kind)) throw new Error('Choose expense type.')
    const forPerson = input.for_person_id || null, paidBy = input.paid_by_person_id || null
    for (const person of [forPerson, paidBy]) if (person) requireFound(queryOne(db, 'SELECT id FROM people WHERE id = ? AND deleted_at IS NULL', [person]), 'Person', person)
    if (forPerson && paidBy) throw new Error('An expense paid by someone else can only be your own.')
    if (forPerson && input.kind !== 'personal') throw new Error('An expense for someone else is not a business or project cost.')
    // Whoever paid: one of your accounts, or a person and then no account at all.
    const bank = paidBy ? null : requireFound(queryOne<BankAccountRow>(db, 'SELECT * FROM bank_accounts WHERE id = ? AND deleted_at IS NULL', [input.bank_account_id]), 'Bank', input.bank_account_id ?? '')
    const currency = bank?.currency ?? input.currency
    if (!currency || !CURRENCIES.includes(currency)) throw new Error('Choose the currency.')
    const who = { bank_account_id: bank?.id ?? null, for_person_id: forPerson, paid_by_person_id: paidBy, currency }
    if (input.kind !== 'project') return { ...input, ...who, project_id: null, cost_treatment: null, project_amount: null, project_currency: null }
    if (!input.project_id || !input.cost_treatment) throw new Error('Choose a project and how its cost is covered.')
    const project = requireFound(queryOne<ProjectRow>(db, 'SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', [input.project_id]), 'Project', input.project_id)
    if (!project.contract_currency) throw new Error('Set the project contract currency first.')
    const amount = currency === project.contract_currency ? input.amount : input.project_amount
    if (amount == null || !Number.isSafeInteger(amount) || amount <= 0) throw new Error('Enter the equivalent amount in the project currency.')
    return { ...input, ...who, project_amount: amount, project_currency: project.contract_currency }
  }
  function create(input: CreateExpenseItemInput) {
    const record = validate(input)
    const gst = purchaseGstValues(record, record.amount)
    const now = nowIsoUtc(), id = uuidV7()
    db.execute(`INSERT INTO expense_items (id, expense_date, description, bank_account_id, currency, amount, kind, project_id,
      cost_treatment, project_amount, project_currency, category_id, for_person_id, paid_by_person_id, gst_amount, vendor_gstin, invoice_id, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL)`, [id, record.expense_date, record.description.trim(), record.bank_account_id,
        record.currency, record.amount, record.kind, record.project_id, record.cost_treatment, record.project_amount, record.project_currency, record.category_id ?? null, record.for_person_id, record.paid_by_person_id, gst.gst_amount, gst.vendor_gstin, now, now])
    return requireFound(getById(id), 'Expense', id)
  }
  function update(id: string, input: CreateExpenseItemInput) {
    const existing = requireFound(getById(id), 'Expense', id)
    if (existing.invoice_id) throw new Error('Remove the expense from its invoice before editing it.')
    const refunds = queryOne<{ total: number; first_date: string | null }>(db, `SELECT COALESCE(SUM(amount), 0) AS total, MIN(received_date) AS first_date
      FROM money_in WHERE expense_id = ? AND deleted_at IS NULL`, [id])!
    if (refunds.total && input.for_person_id) throw new Error('Record a repayment for a recoverable expense.')
    const r = validate(input)
    const gst = purchaseGstValues({ gst_amount: input.gst_amount === undefined ? existing.gst_amount : input.gst_amount, vendor_gstin: input.vendor_gstin === undefined ? existing.vendor_gstin : input.vendor_gstin }, r.amount)
    if (refunds.total) {
      if (r.amount < refunds.total) throw new Error('Refunds cannot be more than the expense.')
      if (r.currency !== existing.currency) throw new Error('Cannot change the currency of an expense with refunds.')
      if (refunds.first_date && r.expense_date > refunds.first_date) throw new Error('Expense date cannot be after its first refund.')
    }
    db.execute('SAVEPOINT expense_update')
    try {
      db.execute(`UPDATE expense_items SET expense_date=?, description=?, bank_account_id=?, currency=?, amount=?, kind=?,
        project_id=?, cost_treatment=?, project_amount=?, project_currency=?, category_id=?, for_person_id=?, paid_by_person_id=?, gst_amount=?, vendor_gstin=?, updated_at=? WHERE id=? AND deleted_at IS NULL`,
        [r.expense_date, r.description.trim(), r.bank_account_id, r.currency, r.amount, r.kind, r.project_id, r.cost_treatment, r.project_amount, r.project_currency,
          r.category_id === undefined ? existing.category_id : r.category_id, r.for_person_id, r.paid_by_person_id, gst.gst_amount, gst.vendor_gstin, nowIsoUtc(), id])
      if (refunds.total && r.kind !== existing.kind) {
        db.execute(`UPDATE money_in SET refund_of = ?, updated_at = MAX(?, COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds'), updated_at)) WHERE expense_id = ? AND deleted_at IS NULL`,
          [r.kind === 'personal' ? 'personal' : 'business', nowIsoUtc(), id])
      }
      const result = requireFound(getById(id), 'Expense', id)
      db.execute('RELEASE SAVEPOINT expense_update')
      return result
    } catch (error) {
      db.execute('ROLLBACK TO SAVEPOINT expense_update')
      db.execute('RELEASE SAVEPOINT expense_update')
      throw error
    }
  }
  function softDelete(id: string) {
    if (queryOne(db, 'SELECT id FROM money_in WHERE expense_id = ? AND deleted_at IS NULL LIMIT 1', [id])) throw new Error('Delete its refunds first.')
    if (getById(id)?.invoice_id) throw new Error('Cannot delete an expense linked to an invoice.')
    db.execute('SAVEPOINT expense_delete')
    try {
      const removed = softDeleteById(db, 'expense_items', id, [['money_in', 'expense_id']], 'Delete its refunds first.')
      if (removed) saveReceipt(db, id, null, 'expense_receipts')
      db.execute('RELEASE SAVEPOINT expense_delete')
      return removed
    } catch (error) {
      db.execute('ROLLBACK TO SAVEPOINT expense_delete')
      db.execute('RELEASE SAVEPOINT expense_delete')
      throw error
    }
  }
  return { list, getById, create, update, softDelete }
}

/** Invoice selection and snapshot live in the invoice transaction. */
export function selectReimbursements(tx: DbExecutor, ids: readonly string[], invoiceId: string, projectId: string | readonly string[] | null, currency: string, markup = 0) {
  if (!Number.isFinite(markup) || markup < 0 || markup > 10) throw new Error('Enter an expense markup between 0 and 1000%.')
  const projects = typeof projectId === 'string' ? [projectId] : projectId ?? []
  const selected = [...new Set(ids)].map(id => {
    const expense = queryOne<ExpenseItemRow & { refunded: number }>(tx, `SELECT expense_items.*, (SELECT COALESCE(SUM(amount), 0)
      FROM money_in WHERE expense_id = expense_items.id AND deleted_at IS NULL) AS refunded
      FROM expense_items WHERE id = ? AND deleted_at IS NULL`, [id])
    if (!expense || expense.kind !== 'project' || expense.cost_treatment !== 'excluded' || !projects.includes(expense.project_id ?? '') ||
        expense.project_currency !== currency || expense.project_amount == null || (expense.invoice_id && expense.invoice_id !== invoiceId))
      throw new Error('Reimbursable expense is unavailable, billed elsewhere, or belongs to another project.')
    const billed = expense.invoice_id ? expense.billed_amount ?? expense.project_amount : billableAmount(expense, expense.refunded, markup)
    if (billed <= 0) throw new Error('An expense with no net project amount cannot be added.')
    return { id, billed }
  })
  const total = selected.reduce((sum, expense) => sum + expense.billed, 0)
  if (!Number.isSafeInteger(total)) throw new Error('Expense total is too large.')
  return { selected, total }
}
export function attachReimbursements(tx: DbExecutor, invoiceId: string, selected: readonly { id: string; billed: number }[]) {
  const now = nowIsoUtc()
  const except = selected.length ? ` AND id NOT IN (${selected.map(() => '?').join(',')})` : ''
  tx.execute('UPDATE expense_items SET invoice_id=NULL, billed_amount=NULL, updated_at=? WHERE invoice_id=? AND deleted_at IS NULL' + except,
    [now, invoiceId, ...selected.map(item => item.id)])
  for (const { id, billed } of selected) tx.execute(
    'UPDATE expense_items SET invoice_id=?, billed_amount=?, updated_at=? WHERE id=? AND deleted_at IS NULL AND (invoice_id IS NULL OR billed_amount IS NULL)',
    [invoiceId, billed, now, id])
}
