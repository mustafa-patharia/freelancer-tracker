import type { BankAccountRow } from '../../../src/data/types';
import { CURRENCIES, CURRENCY_INFO, type Currency } from '../../../src/domain';
import { bankPatterns, cashPattern } from './patterns';

export const accountName = (account: BankAccountRow) => account.nickname || account.bank_name;

/** The accounts switched on for a use. One already chosen on a saved record stays, even if switched off since. */
export function accountsFor(accounts: BankAccountRow[], use: 'use_for_expenses' | 'receive_payments', current?: string | null) {
  return accounts.filter(account => account[use] === 1 || account.id === current);
}

type Held = readonly Pick<BankAccountRow, 'currency'>[];
/** The currencies to choose from: only those with an account, or all of them before the first account is added.
 * `keep` holds any already on the record, so opening an old one never changes its currency. */
export function currencyOptions(accounts: Held, ...keep: (string | null | undefined)[]) {
  return CURRENCIES.filter(currency => !accounts.length || keep.includes(currency) || accounts.some(account => account.currency === currency))
    .map(value => ({ value, label: `${CURRENCY_INFO[value].symbol} ${value}` }));
}

/** What a new record starts in: the default currency, unless there are accounts and none of them is in it. */
export function startCurrency(accounts: Held, home: Currency): Currency {
  return !accounts.length || accounts.some(account => account.currency === home) ? home : accounts[0]!.currency;
}

/** Banks are gunmetal and cash is violet, each with its own pattern, so a card is known before it is read. */
export function accountLook(account: BankAccountRow, accounts: readonly BankAccountRow[]) {
  if (account.kind === 'cash') return { card: 'bg-violet-900', inner: 'bg-violet-800', divider: 'bg-violet-700', pattern: cashPattern };
  const index = accounts.filter(item => item.kind === 'bank').findIndex(item => item.id === account.id);
  return { card: 'bg-ink-500', inner: 'bg-ink-400', divider: 'bg-ink-300', pattern: bankPatterns[Math.max(0, index) % bankPatterns.length]! };
}
