import type { BankAccountRow } from './types'

export const DASHBOARD_ACCOUNT_ORDER_KEY = 'dashboard_account_order'

/** Keeps the saved order for visible accounts and appends any newly visible accounts. */
export function dashboardAccounts(accounts: readonly BankAccountRow[], savedOrder: string | null): BankAccountRow[] {
  const visible = accounts.filter(account => account.show_on_dashboard === 1)
  if (!savedOrder) return visible

  let ids: unknown
  try { ids = JSON.parse(savedOrder) } catch { return visible }
  if (!Array.isArray(ids)) return visible

  const remaining = new Map(visible.map(account => [account.id, account]))
  const ordered: BankAccountRow[] = []
  for (const id of ids) {
    const account = typeof id === 'string' ? remaining.get(id) : undefined
    if (!account) continue
    ordered.push(account)
    remaining.delete(account.id)
  }
  return [...ordered, ...remaining.values()]
}
