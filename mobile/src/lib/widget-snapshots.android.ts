import { useEffect } from 'react';
import { isRunningInExpoGo } from 'expo';
import { calculateInvoice, financialOverview, formatMoney, type Currency } from '../../../src/domain';
import { readMoneyJournal } from '../../../src/data/repositories/moneyJournal';
import type { AppData } from './app-data';
import { useBackgroundVersion } from './live';
import { HIDE_AMOUNTS_KEY } from './privacy';
import { APP_LOCK_KEY } from './security';

function summarize(totals: Map<Currency, number>, empty: string) {
  const lines = [...totals.entries()].sort(([left], [right]) => left.localeCompare(right));
  const amounts = lines.slice(0, lines.length > 3 ? 2 : 3).map(([currency, amount]) => formatMoney(amount, currency));
  if (lines.length > 3) amounts.push(`+${lines.length - 2} more currencies`);
  return amounts.join('\n') || empty;
}

export function useWidgetSnapshots(data: AppData | undefined) {
  const revision = useBackgroundVersion();
  useEffect(() => {
    if (!data || isRunningInExpoGo()) return;
    // Load the native widget module only in builds that include it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { default: AccountBalances } = require('../widgets/AccountBalances') as typeof import('../widgets/AccountBalances');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { default: InvoicesToCollect } = require('../widgets/InvoicesToCollect') as typeof import('../widgets/InvoicesToCollect');
    const { db, repos } = data;
    if (repos.settings.get(APP_LOCK_KEY) === '1' || repos.settings.get(HIDE_AMOUNTS_KEY) !== '0') {
      AccountBalances.updateSnapshot({ summary: 'Amounts hidden' });
      InvoicesToCollect.updateSnapshot({ summary: 'Amounts hidden' });
      return;
    }

    const balances = new Map(repos.bankAccounts.list().map(({ currency }) => [currency, 0]));
    for (const { currency, cash } of financialOverview(readMoneyJournal(db))) {
      if (balances.has(currency)) balances.set(currency, cash);
    }
    const toCollect = new Map<Currency, number>();
    const payments = repos.payments.list();
    for (const invoice of repos.invoices.list()) {
      const { paid_currency: currency, receivable } = calculateInvoice(invoice, payments);
      if (receivable > 0) toCollect.set(currency, (toCollect.get(currency) ?? 0) + receivable);
    }

    AccountBalances.updateSnapshot({ summary: summarize(balances, 'No payment methods') });
    InvoicesToCollect.updateSnapshot({ summary: summarize(toCollect, 'No unpaid invoices') });
  }, [data, revision]);
}
