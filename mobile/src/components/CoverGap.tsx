import { useMemo, useState } from 'react';
import { formatMoney, shortOf } from '../../../src/domain';
import { accountBalances, saveCovered } from '../../../src/data/cover';
import type { Repositories } from '../../../src/data/repositories';
import type { BankAccountRow } from '../../../src/data/types';
import { accountName } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor } from '../lib/form';
import { useDataVersion } from '../lib/live';
import { Dropdown } from './Dropdown';
import MoneyField from './MoneyField';
import { Card } from './surfaces';
import { showPopUp } from '../lib/pop-up';

type Spend = {
  /** The account the money leaves. */
  bank?: BankAccountRow;
  /** How much more leaves it than is recorded now, in its currency. */
  out: number;
  date: string;
  /** Kept on the covering transfer. */
  notes: string;
  /** An account that can't cover, such as the one a transfer goes to. */
  except?: string;
  /** An account with nothing in it is refused instead of covered in full. */
  refuseEmpty?: boolean;
};

/** No record may take an account below zero. Every screen where money leaves an account saves through this:
 * `CoverGap` appears by itself when the account is short, for choosing who covers it, and `save` records both together. */
export function useCover({ bank, out, date, notes, except, refuseEmpty }: Spend) {
  const { db, repos } = useAppData();
  const version = useDataVersion();
  const [picked, setPicked] = useState(''), [sent, setSent] = useState('');
  const { banks, held } = useMemo(() => { void version; return { banks: repos.bankAccounts.list(), held: accountBalances(db, repos) }; }, [db, repos, version]);
  const available = bank ? held.get(bank.id) ?? 0 : 0;
  const missing = bank && !(refuseEmpty && available <= 0) ? shortOf(available, out) : 0;
  const helpers = banks.filter(item => item.id !== bank?.id && item.id !== except && (item.currency === bank?.currency ? held.get(item.id)! >= missing : held.get(item.id)! > 0));
  const helper = helpers.find(item => item.id === picked);

  /** `record` must save through the repositories it is given. `done` runs once everything is saved. */
  async function save(record: (repos: Repositories) => unknown, done: () => void) {
    if (bank && missing > 0) {
      if (!helper) throw new Error(helpers.length ? 'Choose the account that covers the missing amount.' : 'No account can cover the missing amount.');
      await saveCovered(db, { from_bank_id: helper.id, to_bank_id: bank.id, date, missing, notes, sent_amount: helper.currency === bank.currency ? missing : amountMinor(sent) }, async inside => { await record(inside); });
    } else await record(repos);
    const left = accountBalances(db, repos);
    const empty = [bank, missing > 0 ? helper : undefined].filter(item => !!item).filter(item => item.show_on_dashboard === 1 && left.get(item.id) === 0 && held.get(item.id) !== 0);
    setPicked('');
    setSent('');
    done();
    if (!empty.length) return;
    const one = empty.length === 1, names = empty.map(accountName).join(' and ');
    showPopUp(`Hide ${names}?`, `${one ? 'This account is' : 'These accounts are'} now at zero. Hide ${one ? 'it' : 'them'} from the dashboard? Show on Dashboard, in the account's own settings, brings ${one ? 'it' : 'them'} back.`, [
      { text: 'Keep on Dashboard', style: 'cancel' },
      { text: 'Hide', onPress: () => { empty.forEach(item => repos.bankAccounts.update(item.id, { show_on_dashboard: 0 })); } },
    ]);
  }

  return { bank, available, missing, helpers, helper, held, sent, setSent, pick: (id: string) => { setPicked(id); setSent(''); }, save };
}

/** Choosing the account that covers the gap. Put it under the amount: it shows only while the account is short. */
export function CoverGap({ cover, form }: { cover: ReturnType<typeof useCover>; form: { busy: boolean; setError: (error: string) => void } }) {
  const { bank, available, missing, helpers, helper, held } = cover;
  if (!bank || !missing) return null;
  const name = accountName(bank), has = `${name} has ${formatMoney(available, bank.currency)}`;
  return <Card><Card.Body className="gap-4">
    <Card.Title>{`Cover ${formatMoney(missing, bank.currency)}`}</Card.Title>
    <Card.Description>{helpers.length ? `${has}. The missing amount moves in from another account first, as its own transfer, so ${name} ends at zero.`
      : `${has}, and no other account can cover the rest. Choose another account or a smaller amount, or correct the opening balance if it is wrong.`}</Card.Description>
    {helpers.length > 0 && <Dropdown label="Take It From" placeholder="Choose Account" disabled={form.busy} value={helper?.id ?? ''} onChange={id => { cover.pick(id); form.setError(''); }}
      options={helpers.map(item => ({ value: item.id, label: `${accountName(item)}, ${formatMoney(held.get(item.id)!, item.currency)}` }))}/>}
    {helper && helper.currency !== bank.currency && <MoneyField label={`Amount Leaving ${accountName(helper)}`} currency={helper.currency} value={cover.sent} onChange={cover.setSent} required/>}
  </Card.Body></Card>;
}
