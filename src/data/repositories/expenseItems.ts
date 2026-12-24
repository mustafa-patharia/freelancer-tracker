import type { DbClient, DbExecutor } from '../db'
import { nowIsoUtc, uuidV7 } from '../ids'
import type { BankAccountRow, CreateExpenseItemInput, ExpenseItemRow, ProjectRow } from '../types'
import { queryAll, queryOne, requireFound, softDeleteById } from './base'

export function createExpenseItemsRepository(db: DbClient) {
  function list() { return queryAll<ExpenseItemRow>(db, 'SELECT * FROM expense_items WHERE deleted_at IS NULL ORDER BY expense_date DESC, created_at DESC') }
  function getById(id: string) { return queryOne<ExpenseItemRow>(db, 'SELECT * FROM expense_items WHERE id = ? AND deleted_at IS NULL', [id]) }
  function validate(input: CreateExpenseItemInput) {
    const date = new Date(input.expense_date + 'T00:00:00Z')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expense_date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.expense_date) throw new Error('Enter a valid expense date.')
    if (!input.description.trim()) throw new Error('Enter what you purchased.')
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new Error('Enter a positive expense amount.')
    if (!['freelance', 'project', 'personal'].includes(input.kind)) throw new Error('Choose expense type.')
    const bank = requireFound(queryOne<BankAccountRow>(db, 'SELECT * FROM bank_accounts WHERE id = ? AND deleted_at IS NULL', [input.bank_account_id]), 'Bank', input.bank_account_id)
    if (input.kind !== 'project') return { ...input, currency: bank.currency, project_id: null, cost_treatment: null, project_amount: null, project_currency: null }
    if (!input.project_id || !input.cost_treatment) throw new Error('Choose a project and how its cost is covered.')
    const project = requireFound(queryOne<ProjectRow>(db, 'SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', [input.project_id]), 'Project', input.project_id)
    if (!project.contract_currency) throw new Error('Set the project contract currency first.')
    const amount = bank.currency === project.contract_currency ? input.amount : input.project_amount
    if (amount == null || !Number.isSafeInteger(amount) || amount <= 0) throw new Error('Enter the equivalent amount in the project currency.')
    return { ...input, currency: bank.currency, project_amount: amount, project_currency: project.contract_currency }
  }
  function create(input: CreateExpenseItemInput) {
    const record = validate(input)
    const now = nowIsoUtc(), id = uuidV7()
    db.execute(`INSERT INTO expense_items (id, expense_date, description, bank_account_id, currency, amount, kind, project_id,
      cost_treatment, project_amount, project_currency, category_id, invoice_id, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL)`, [id, record.expense_date, record.description.trim(), record.bank_account_id,
        record.currency, record.amount, record.kind, record.project_id, record.cost_treatment, record.project_amount, record.project_currency, record.category_id ?? null, now, now])
    return requireFound(getById(id), 'Expense', id)
  }
  function update(id: string, input: CreateExpenseItemInput) {
    const existing = requireFound(getById(id), 'Expense', id)
    if (existing.invoice_id) throw new Error('Remove the expense from its invoice before editing it.')
    const r = validate(input)
    db.execute(`UPDATE expense_items SET expense_date=?, description=?, bank_account_id=?, currency=?, amount=?, kind=?,
      project_id=?, cost_treatment=?, project_amount=?, project_currency=?, category_id=?, updated_at=? WHERE id=? AND deleted_at IS NULL`,
      [r.expense_date, r.description.trim(), r.bank_account_id, r.currency, r.amount, r.kind, r.project_id, r.cost_treatment, r.project_amount, r.project_currency,
        r.category_id === undefined ? existing.category_id : r.category_id, nowIsoUtc(), id])
    return requireFound(getById(id), 'Expense', id)
  }
  function softDelete(id: string) {
    if (getById(id)?.invoice_id) throw new Error('Cannot delete an expense linked to an invoice.')
    return softDeleteById(db, 'expense_items', id)
  }
  return { list, getById, create, update, softDelete }
}

/** Invoice selection and snapshot must live in the same SQL transaction as the invoice. */
export function selectReimbursements(tx: DbExecutor, ids: readonly string[], invoiceId: string, projectId: string | null, currency: string) {
  const selected = [...new Set(ids)]
  let total = 0
  for (const id of selected) {
    const expense = queryOne<ExpenseItemRow>(tx, 'SELECT * FROM expense_items WHERE id=? AND deleted_at IS NULL', [id])
    if (!expense || expense.kind !== 'project' || expense.cost_treatment !== 'excluded' || expense.project_id !== projectId ||
        expense.project_currency !== currency || expense.project_amount == null || (expense.invoice_id && expense.invoice_id !== invoiceId))
      throw new Error('Reimbursable expense is unavailable, billed elsewhere, or belongs to another project.')
    total += expense.project_amount
  }
  if (!Number.isSafeInteger(total)) throw new Error('Expense total is too large.')
  return { selected, total }
}
export function attachReimbursements(tx: DbExecutor, invoiceId: string, ids: readonly string[]) {
  tx.execute('UPDATE expense_items SET invoice_id=NULL, updated_at=? WHERE invoice_id=? AND deleted_at IS NULL', [nowIsoUtc(), invoiceId])
  for (const id of ids) tx.execute('UPDATE expense_items SET invoice_id=?, updated_at=? WHERE id=? AND deleted_at IS NULL', [invoiceId, nowIsoUtc(), id])
}
