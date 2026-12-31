import { router } from 'expo-router';
import type { ExpenseStanding, ExpenseStatus } from '../../../src/data/expenseOverview';
import type { Repositories } from '../../../src/data/repositories';
import type { ExpenseItemRow } from '../../../src/data/types';

export const EXPENSE_TYPES = ['Project', 'Business', 'Personal', 'Recoverable'] as const;
export type ExpenseType = typeof EXPENSE_TYPES[number];
export const typeOf = (expense: Pick<ExpenseItemRow, 'kind' | 'for_person_id'>): ExpenseType =>
  expense.for_person_id ? 'Recoverable' : expense.kind === 'project' ? 'Project' : expense.kind === 'freelance' ? 'Business' : 'Personal';

/** Orange waits for a step, violet waits for a person, lime has come back. */
export const STATUS_TEXT: Record<ExpenseStatus, string> = {
  Paid: 'text-muted', Unbilled: 'text-spend', Invoiced: 'text-muted', Recoverable: 'text-violet-800 dark:text-violet-300', Payable: 'text-spend',
  Refunded: 'text-gain', Reimbursed: 'text-gain', Settled: 'text-gain',
};

/** The short line under an amount in a list. An expense that is simply paid needs none. */
export function standingLine({ status, refunded, due, dueCurrency }: ExpenseStanding, amount: number, currency: ExpenseItemRow['currency'], money: (value: number, currency: ExpenseItemRow['currency']) => string) {
  if ((status === 'Recoverable' || status === 'Payable') && due < amount) return { text: `${money(due, dueCurrency)} due`, tone: STATUS_TEXT[status] };
  if (refunded && status !== 'Refunded' && status !== 'Invoiced' && status !== 'Reimbursed') return { text: `${money(refunded, currency)} refunded`, tone: STATUS_TEXT.Refunded };
  return status === 'Paid' ? null : { text: status, tone: STATUS_TEXT[status] };
}

/** Money already noted as pending is received on its invoice, so it is not entered twice. */
export function collectInvoice(repos: Repositories, invoiceId: string) {
  const pending = repos.payments.listByInvoice(invoiceId).some(payment => payment.status === 'Pending');
  if (pending) router.push({ pathname: '/invoice-detail', params: { id: invoiceId } });
  else router.push({ pathname: '/payment', params: { invoiceId } });
}

/** Opens the record that settles what is open with a person, already filled in. */
export function settlePerson(repos: Repositories, personId: string, { amount, currency }: { amount: number; currency: ExpenseItemRow['currency'] }) {
  const account = repos.settings.get('default_account_' + currency) ?? repos.bankAccounts.list().find(bank => bank.currency === currency)?.id;
  const params = { person: personId, amount: String(Math.abs(amount) / 100), ...(account ? { bank: account } : {}) };
  if (amount > 0) router.push({ pathname: '/money-in', params: { ...params, kind: 'repayment' } });
  else router.push({ pathname: '/expense', params: { ...params, description: `Settlement, ${repos.people.getById(personId)?.name ?? ''}` } });
}
