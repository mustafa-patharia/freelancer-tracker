import { router, useLocalSearchParams } from 'expo-router';
import { accountBalances } from '../../../src/data/cover';
import { defaultAccountKey, getHomeCurrency } from '../../../src/data/repositories/settings';
import type { CreateMoneyInput, MoneyInKind, MoneyInRow } from '../../../src/data/types';
import { formatMoney } from '../../../src/domain';
import DateField from '../components/DateField';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import { AmountInput, InputRow, Rows, ValueRow } from '../components/Rows';
import { Alert } from '../components/surfaces';
import { accountName } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, amountSoFar, today, useForm } from '../lib/form';
import { MONEY_IN, needsPerson, NEW_PERSON, personOptions, savedPerson } from '../lib/people';
import { showPopUp } from '../lib/pop-up';

const kinds = (Object.keys(MONEY_IN) as MoneyInKind[]).map(value => ({ value, label: MONEY_IN[value] }));

/** The kinds that name the screen themselves, because a button elsewhere already chose them. */
const TITLES: Partial<Record<MoneyInKind, string>> = { refund: 'Refund', repayment: 'Repayment', held: 'Advance' };

/** Money that reaches an account without an invoice. Money from a client is a payment on its invoice instead. */
export default function MoneyInScreen() {
  const { id, bank, kind, person, amount, date, expense: expenseId } = useLocalSearchParams<{ id?: string; bank?: string; kind?: MoneyInKind; person?: string; amount?: string; date?: string; expense?: string }>();
  const { db, repos } = useAppData();
  const existing = id ? repos.moneyIn.getById(id) : null, accounts = repos.bankAccounts.list(), people = repos.people.list();
  // A refund of one expense already knows its kind, account and the most it can be.
  const linked = existing?.expense_id ?? expenseId, expense = linked ? repos.expenseItems.getById(linked) : null;
  const refunded = expense ? repos.moneyIn.list().reduce((sum, row) => sum + (row.expense_id === expense.id && row.id !== existing?.id ? row.amount : 0), 0) : 0;
  const choices = expense ? accounts.filter(item => item.currency === expense.currency) : accounts;
  const start = existing?.bank_account_id ?? bank ?? expense?.bank_account_id ?? (choices.length === 1 ? choices[0]!.id : repos.settings.get(defaultAccountKey(expense?.currency ?? getHomeCurrency(db))) ?? '');
  const form = useForm({
    kind: existing?.kind ?? kind ?? '', person: existing?.person_id ?? person ?? '', name: '', refundOf: existing?.refund_of ?? 'personal',
    amount: existing ? String(existing.amount / 100) : amount ?? (expense ? String((expense.amount - refunded) / 100) : ''), bank: start,
    date: existing?.received_date ?? date ?? today(), description: existing?.description ?? (expense ? `Refund, ${expense.description}` : ''),
  });
  const { values, change, busy } = form, into = choices.find(item => item.id === values.bank), chosen = MONEY_IN[values.kind as MoneyInKind], withPerson = needsPerson(values.kind);
  // Money already spent can't be taken back out without saying what that does to the account.
  const leaves = (row: MoneyInRow, stays: number) => {
    const account = accounts.find(item => item.id === row.bank_account_id), left = (accountBalances(db, repos).get(row.bank_account_id) ?? 0) - row.amount + stays;
    return account && left < 0 && stays < row.amount ? `${accountName(account)} has already used this money and would go to ${formatMoney(left, account.currency)}.` : '';
  };
  const save = () => void form.submit(() => {
    const record = (): void => {
      const input: CreateMoneyInput = { received_date: values.date, description: values.description.trim() || chosen!, bank_account_id: values.bank, amount: amountMinor(values.amount), kind: values.kind as MoneyInKind,
        refund_of: values.refundOf as 'personal' | 'business', expense_id: values.kind === 'refund' ? expense?.id ?? null : null, person_id: withPerson ? savedPerson(repos, values.person, values.name) : null };
      if (existing) repos.moneyIn.update(existing.id, input); else repos.moneyIn.create(input);
      router.back();
    };
    if (id && !existing) throw new Error('This record was not found.');
    amountMinor(values.amount);
    const warning = existing && leaves(existing, existing.bank_account_id === values.bank ? amountSoFar(values.amount) : 0);
    if (warning) showPopUp('Negative Balance', warning, [{ text: 'Cancel', style: 'cancel' }, { text: 'Save', onPress: () => void form.submit(record) }]);
    else record();
  });
  const named = TITLES[values.kind as MoneyInKind], fixed = !existing && !!kind && !!named;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions title={existing ? `Edit ${named ?? 'Credit'}` : fixed ? `New ${named}` : 'New Credit'} actions={existing ? [{ icon: 'trash', label: 'Delete Credit', danger: true, onPress: () => showPopUp('Delete Credit', `The account balance will be adjusted. ${leaves(existing, 0)}`.trim(), [
      { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void form.submit(() => { repos.moneyIn.softDelete(existing.id); router.back(); }) }]) }] : []}/>
    <AmountInput currency={into?.currency ?? expense?.currency ?? getHomeCurrency(db)} value={values.amount} onChange={value => change('amount', value)}/>
    <Rows>
      {expense ? <ValueRow label="Expense" value={expense.description}/> : !fixed && <Dropdown look="row" label="Type" placeholder="Select" options={kinds} value={values.kind} disabled={busy} onChange={value => change('kind', value as MoneyInKind)}/>}
      {withPerson && <Dropdown look="row" label="Payer" placeholder="Select" options={[...personOptions(people), { value: NEW_PERSON, label: 'New Person' }]} value={values.person} disabled={busy} onChange={value => change('person', value)}/>}
      {withPerson && values.person === NEW_PERSON && <InputRow label="Name" value={values.name} onChangeText={value => change('name', value)} placeholder="Required" autoCapitalize="words"/>}
      {values.kind === 'refund' && !expense && <Dropdown look="row" label="Expense Type" options={[{ value: 'personal', label: 'Personal' }, { value: 'business', label: 'Business' }]} value={values.refundOf} disabled={busy} onChange={value => change('refundOf', value as 'personal')}/>}
      <Dropdown look="row" label="Account" placeholder="Select" options={choices.map(item => ({ value: item.id, label: `${accountName(item)}, ${item.currency}` }))} value={into?.id ?? ''} disabled={busy} onChange={value => change('bank', value)}/>
      <DateField look="row" label="Date" value={values.date} onChange={value => change('date', value)} past/>
      <InputRow label="Description" value={values.description} placeholder={chosen ?? 'Optional'} onChangeText={value => change('description', value)}/>
    </Rows>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={busy || !chosen || !into || !values.amount || (withPerson && (!values.person || (values.person === NEW_PERSON && !values.name.trim())))} onPress={save}>{`Save ${named ?? 'Credit'}`}</LimeButton>
  </FormScroll>;
}
