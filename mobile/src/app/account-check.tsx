import { useMemo } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { balanceOn, checkAccount } from '../../../src/data/reconcile';
import { formatMoney } from '../../../src/domain';
import DateField from '../components/DateField';
import { FormScroll } from '../components/FormScroll';
import { Section } from '../components/Section';
import { LimeButton } from '../components/LimeButton';
import MoneyField from '../components/MoneyField';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { RowAmount } from '../components/RowEnd';
import { accountName } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, today, useForm } from '../lib/form';
import { useDataVersion } from '../lib/live';
import { usePeople } from '../lib/people';
import { showPopUp } from '../lib/pop-up';
import { showDate } from '../lib/dates';

/** Compares one account with the bank, or with the cash counted, and offers the one step that makes them agree. */
export default function AccountCheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { db, repos } = useAppData(), version = useDataVersion();
  const form = useForm({ date: today(), actual: '' }), { values, change, busy } = form;
  const bank = repos.bankAccounts.getById(id), people = usePeople(repos, version);
  const tracker = useMemo(() => { void version; return bank ? balanceOn(db, bank.id, values.date) : 0; }, [db, bank, values.date, version]);
  if (!bank) return <View className="p-4"><Text className="font-normal text-foreground">Account not found.</Text></View>;
  const cash = bank.kind === 'cash', money = (amount: number) => formatMoney(amount, bank.currency), checks = repos.accountChecks.list(bank.id);
  let actual: number | null = null;
  try { actual = amountMinor(values.actual, true); } catch { /* still typing */ }
  const missing = actual == null ? 0 : tracker - actual, source = cash ? 'Counted Balance' : 'Bank Balance';
  // Money someone gave you to spend for them may already be spent, and that is not your own spending. What you owe because they paid for you is not in the account, so it does not count here.
  const givenBy = new Map<string, number>();
  if (missing > 0) for (const row of repos.moneyIn.list()) if (row.kind === 'held' && row.person_id && row.bank_account_id === bank.id) givenBy.set(row.person_id, (givenBy.get(row.person_id) ?? 0) + row.amount);
  const holding = people.flatMap(({ person, open }) => {
    const owed = -(open.find(row => row.currency === bank.currency)?.amount ?? 0), amount = Math.min(owed, givenBy.get(person.id) ?? 0);
    return amount > 0 ? [{ person, amount }] : [];
  });
  const save = (spend: boolean) => void form.submit(async () => {
    await checkAccount(db, { bankId: bank.id, date: values.date, actual: amountMinor(values.actual, true), ...(spend ? { spend: { description: 'Personal spending' } } : {}) });
    change('actual', '');
    showPopUp(spend || !missing ? 'Reconciled' : 'Reconciliation Saved', spend ? `${money(missing)} is now a personal expense, so ${accountName(bank)} agrees with ${cash ? 'your count' : 'the bank'}.`
      : missing ? 'The difference is kept with the date, so you can come back to it.' : `${accountName(bank)} agrees with ${cash ? 'your count' : 'the bank'}.`);
  });
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: cash ? 'Cash Count' : 'Reconciliation' }}/>
    <Card><Card.Body className="gap-4">
      <MoneyField label={cash ? 'Counted Balance' : 'Bank Balance'} currency={bank.currency} value={values.actual} onChange={value => change('actual', value)} required/>
      <DateField label="Date" value={values.date} onChange={value => change('date', value)} past/>
    </Card.Body></Card>
    {actual != null && <Card className={missing > 0 ? 'bg-tint-orange' : missing < 0 ? 'bg-tint-violet' : 'bg-tint-lime'}><Card.Body className="gap-3">
      {(() => { const ink = missing > 0 ? 'text-on-orange' : missing < 0 ? 'text-on-violet' : 'text-on-lime'; return <>
        <View className="gap-1"><Text className={`font-medium ${ink}`}>{missing > 0 ? 'Unrecorded Expenses' : missing < 0 ? 'Unrecorded Credits' : 'Reconciled'}</Text>
          <Text className={`font-display text-3xl ${ink}`} adjustsFontSizeToFit numberOfLines={1}>{money(Math.abs(missing) || actual)}</Text></View>
        {missing !== 0 && ([['Recorded Balance', tracker], [source, actual]] as const).map(([label, amount]) => <View key={label} className="flex-row justify-between gap-2"><Text className={`font-normal ${ink}`}>{label}</Text><Text className={`font-semibold ${ink}`}>{money(amount)}</Text></View>)}
        {missing !== 0 && <Text className={`font-normal ${ink}`}>{missing > 0 ? 'Saved as one personal expense on this date.'
          : 'A payment, refund, interest or transfer is missing.'}</Text>}
      </>; })()}
    </Card.Body></Card>}
    {holding.length > 0 && <Alert status="warning"><Alert.Indicator/><Alert.Content><Alert.Title>{`Advance from ${holding[0]!.person.name}: ${money(holding[0]!.amount)}`}</Alert.Title>
      <Alert.Description>Expenses from this advance must be recorded first. The rest counts as personal spending.</Alert.Description>
      <Button size="sm" variant="ghost" className="mt-3" onPress={() => router.push({ pathname: '/expense', params: { person: holding[0]!.person.id, bank: bank.id, date: values.date } })}>{'Record Expense'}</Button></Alert.Content></Alert>}
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {actual != null && missing > 0 && <LimeButton isDisabled={busy} onPress={() => save(true)}>Record Expense</LimeButton>}
    {actual != null && missing < 0 && <LimeButton isDisabled={busy} onPress={() => router.push({ pathname: '/money-in', params: { bank: bank.id, date: values.date, amount: String(-missing / 100) } })}>Record Credit</LimeButton>}
    {actual != null && <Button variant={missing ? 'outline' : 'primary'} isDisabled={busy} onPress={() => save(false)}>{missing ? 'Save Difference' : 'Save Reconciliation'}</Button>}
    {checks.length > 0 && <Section title="History">
      <ListGroup>{checks.slice(0, 12).map((check, index) => { const gap = check.tracker_balance - check.actual_balance; return <View key={check.id}>{index > 0 && <Separator className="mx-4"/>}
        <ListGroup.Item disabled={!check.expense_id} onPress={() => { if (check.expense_id && repos.expenseItems.getById(check.expense_id)) router.push({ pathname: '/expense-detail', params: { id: check.expense_id } }); }}>
          <ListGroup.ItemContent><ListGroup.ItemTitle>{showDate(check.check_date)}</ListGroup.ItemTitle><ListGroup.ItemDescription>{!gap ? 'Matched' : check.expense_id ? `${money(gap)} added as a personal expense` : `${money(Math.abs(gap))} ${gap > 0 ? 'less' : 'more'} than the tracker`}</ListGroup.ItemDescription></ListGroup.ItemContent>
          <RowAmount amount={money(check.actual_balance)}/>
        </ListGroup.Item></View>; })}</ListGroup></Section>}
  </FormScroll>;
}
