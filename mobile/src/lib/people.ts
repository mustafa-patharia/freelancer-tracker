import { useMemo } from 'react';
import type { Repositories } from '../../../src/data/repositories';
import type { MoneyInKind } from '../../../src/data/types';
import { CURRENCIES, type Currency, type CurrencyTotals } from '../../../src/domain';
import type { Option } from './form';

/** The last choice in every list of people: it opens a box for the name, and the person is added when the record is saved. */
export const NEW_PERSON = 'new';
export const personOptions = (people: readonly { id: string; name: string }[], label = (name: string) => name): Option[] =>
  people.map(person => ({ value: person.id, label: label(person.name) }));

/** The person chosen, or the one just typed. A name already in the list is that person, not a second one. */
export function savedPerson(repos: Repositories, chosen: string, name: string) {
  if (chosen !== NEW_PERSON) return chosen;
  return (repos.people.byName(name) ?? repos.people.create(name)).id;
}

/** What is still open with someone, in the app's currency order. Positive: they owe you. */
export const openAmounts = (totals: CurrencyTotals = {}) =>
  CURRENCIES.flatMap(currency => totals[currency] ? [{ currency, amount: totals[currency]! }] : []) as { currency: Currency; amount: number }[];

export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase()).join('');

/** Money that comes in without an invoice: what each kind is called. */
export const MONEY_IN: Record<MoneyInKind, string> = { refund: 'Refund', interest: 'Interest or Cashback', repayment: 'Repayment', held: 'Advance', other: 'Other Income' };
export const needsPerson = (kind: string) => kind === 'repayment' || kind === 'held';

/** Everyone, with what is open. `version` comes from the live data, so it is worked out again only after a save. */
export function usePeople(repos: Repositories, version: number) {
  return useMemo(() => {
    void version;
    const balances = repos.people.balances();
    return repos.people.list().map(person => ({ person, open: openAmounts(balances.get(person.id)) }));
  }, [repos, version]);
}
