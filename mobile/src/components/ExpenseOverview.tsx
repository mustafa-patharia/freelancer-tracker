import { useMemo, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { PressableFeedback, Separator } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { Text } from './Text';
import { expenseOverview } from '../../../src/data/expenseOverview';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import type { ExpenseItemRow } from '../../../src/data/types';
import { formatMoney, type Currency } from '../../../src/domain';
import { accountName, currencyOptions, startCurrency } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { showDay } from '../lib/dates';
import { collectInvoice, settlePerson, typeOf } from '../lib/expenses';
import { today } from '../lib/form';
import DateField from './DateField';
import { Dropdown } from './Dropdown';
import { ListGroup, Squircle } from './surfaces';
import { RowAmount } from './RowEnd';

/** Orange waits to be collected, violet waits for a person, and what you owe has no colour of its own. */
const TILES = { orange: ['bg-tint-orange', 'text-on-orange'], violet: ['bg-tint-violet', 'text-on-violet'], neutral: ['bg-tint-neutral', 'text-foreground'] } as const;

type Options = {
  version: number;
  /** False while another list is on screen, so nothing is worked out for it. */
  active: boolean;
  /** The types chosen in the quick filters. None means every type. */
  types: readonly string[];
  renderExpense: (expense: ExpenseItemRow, first: boolean) => ReactNode;
};
const NONE = { currencies: [], home: 'INR' as Currency, expenses: [], others: [] };

/** `totals` holds every amount still open with the step that closes it, then what one month cost. `list` holds the records behind that number.
 * The month, the currency and the type apply to the total and its list alike, so the two always agree. */
export function useExpenseMonth({ version, active, types, renderExpense }: Options) {
  const { db, repos } = useAppData();
  const [month, setMonth] = useState(today().slice(0, 7)), [picked, setPicked] = useState('');
  const { currencies, home, expenses, others } = useMemo(() => { void version;
    if (!active) return NONE;
    const banks = repos.bankAccounts.list(), expenses = repos.expenseItems.list(), names = new Map(banks.map(bank => [bank.id, accountName(bank)])), bills = new Map(repos.payables.list().map(bill => [bill.id, bill]));
    // Net Spending also counts these, so the list shows them beside the expenses.
    const others = [
      ...repos.expenses.list().map(row => ({ id: row.id, date: row.month, currency: row.currency, amount: row.personal + row.business, type: '', title: 'Monthly Total', detail: names.get(row.bank_account_id ?? '') ?? 'No Account', open: () => router.push({ pathname: '/legacy-expense', params: { id: row.id } }) })),
      ...repos.payables.listPayments().flatMap(row => { const bill = bills.get(row.bill_id);
        return bill ? [{ id: row.id, date: row.payment_date, currency: row.currency, amount: row.amount, type: '', title: bill.description, detail: `Vendor Bill, ${showDay(row.payment_date)}`, open: () => router.push({ pathname: '/bill-detail', params: { id: bill.id } }) }] : []; }),
      ...repos.moneyIn.list().filter(row => row.refund_of).map(row => ({ row, expense: expenses.find(expense => expense.id === row.expense_id) })).map(({ row, expense }) => ({ id: row.id, date: row.received_date, currency: row.currency, amount: -row.amount, type: expense ? typeOf(expense) : '', title: expense?.description ?? row.description, detail: `Refund, ${showDay(row.received_date)}`, open: () => router.push({ pathname: '/money-in', params: { id: row.id } }) })),
    ];
    return { currencies: currencyOptions(banks, ...expenses.map(item => item.currency)), home: startCurrency(banks, getHomeCurrency(db)), expenses, others };
  }, [db, repos, version, active]);
  const currency = (currencies.find(option => option.value === picked)?.value ?? home) as Currency;
  const all = useMemo(() => { void version;
    if (!active) return [];
    return [currency, ...currencies.map(option => option.value as Currency).filter(value => value !== currency)].map(value => ({ currency: value, data: expenseOverview(db, repos, value, month) }));
  }, [db, repos, version, active, currencies, currency, month]);
  const { business = 0, personal = 0, net = 0 } = all[0]?.data ?? {};

  const open = all.flatMap(({ currency, data: { unbilled, invoiced, recoverable, payable } }) => {
    const settle = (ids: string[], amount: number) => ids.length === 1 ? settlePerson(repos, ids[0]!, { amount, currency }) : router.push('/people');
    return [
      { name: 'Unbilled', tone: 'orange', amount: unbilled.amount, action: 'Invoice',
        go: () => router.push({ pathname: '/unbilled-expenses', params: unbilled.projects[0] ? { projectId: unbilled.projects[0].project_id } : {} }) },
      { name: 'Invoiced', tone: 'orange', amount: invoiced.amount, action: 'Collect',
        go: () => invoiced.invoice_ids.length === 1 ? collectInvoice(repos, invoiced.invoice_ids[0]!) : router.push('/invoice-picker') },
      { name: 'Recoverable', tone: 'violet', amount: recoverable.amount, action: 'Settle', go: () => settle(recoverable.person_ids, recoverable.amount) },
      { name: 'Payable', tone: 'neutral', amount: payable.amount, action: 'Pay',
        go: () => !payable.bill_ids.length ? settle(payable.person_ids, -payable.amount) : payable.bill_ids.length === 1 && !payable.person_ids.length ? router.push({ pathname: '/bill-detail', params: { id: payable.bill_ids[0]! } }) : router.push('/bills') },
    ].filter(row => row.amount > 0).map(row => ({ ...row, currency }));
  });
  const tiles = open.map(row => { const [fill, on] = TILES[row.tone as keyof typeof TILES];
    return <PressableFeedback key={row.name + row.currency} accessibilityRole="button" accessibilityLabel={`${row.action}, ${row.name} ${formatMoney(row.amount, row.currency)}`} onPress={row.go} className={`p-4 gap-2 ${open.length > 3 ? 'w-32' : 'flex-1'}`}>
      <Squircle className={fill}/>
      <View><Text className={`font-normal text-sm ${on}`} numberOfLines={1}>{row.name}</Text><Text className={`font-semibold text-lg ${on}`} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(row.amount, row.currency)}</Text></View>
      <View className="h-8 items-center justify-center rounded-full bg-surface"><Text className="font-medium text-sm text-foreground">{row.action}</Text></View>
    </PressableFeedback>; });

  const inMonth = [...expenses.filter(row => row.currency === currency && row.expense_date.startsWith(month)).map(expense => ({ date: expense.expense_date, type: typeOf(expense) as string, amount: expense.amount, expense })),
    ...others.filter(row => row.currency === currency && row.date.startsWith(month)).map(other => ({ date: other.date, type: other.type, amount: other.amount, other }))].sort((a, b) => b.date.localeCompare(a.date));
  const rows = types.length ? inMonth.filter(row => types.includes(row.type)) : inMonth;
  // Net Spending leaves out what a customer or another person pays back. One type on its own is simply what its records add up to.
  const amount = types.length ? rows.reduce((sum, row) => sum + row.amount, 0) : net;
  // Refunds can take one side below zero, and then the bar would say nothing true.
  const bar = !types.length && business >= 0 && personal >= 0 && net > 0;
  const totals = <>
    {open.length > 3 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4 grow-0" contentContainerClassName="gap-2 px-4">{tiles}</ScrollView> : open.length > 0 && <View className="flex-row gap-2">{tiles}</View>}
    <View className="px-4 py-4 gap-1">
      <Squircle className="bg-ink-500"/>
      <View className="flex-row items-center justify-between gap-2">
        <DateField look="compact" label="Month" value={month} onChange={setMonth} monthOnly past/>
        {currencies.length > 1 && <Dropdown look="compact" label="Currency" options={currencies} value={currency} onChange={setPicked}/>}
      </View>
      <Text className="pt-1 font-normal text-base text-silver-300" numberOfLines={1}>{types.length ? types.join(', ') : 'Net Spending'}</Text>
      <Text className="font-display text-snow-500 text-title" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(amount, currency)}</Text>
      {bar && <View className="flex-row gap-1 my-2 h-2" accessible={false}>{business > 0 && <View className="rounded-full bg-orange-500" style={{ flex: business }}/>}{personal > 0 && <View className="rounded-full bg-orange-300" style={{ flex: personal }}/>}</View>}
      {!types.length && net !== 0 && <View className="flex-row justify-between gap-3">{([['Business', business], ['Personal', personal]] as const).map(([label, value]) => <Text key={label} className="font-normal text-silver-300">{label} {formatMoney(value, currency)}</Text>)}</View>}
    </View>
  </>;
  const list = rows.length ? <ListGroup>
    {rows.map((row, index) => 'expense' in row ? <View key={row.expense.id}>{renderExpense(row.expense, index === 0)}</View> : <View key={row.other.id}>{index > 0 && <Separator className="mx-4"/>}
      <ListGroup.Item onPress={row.other.open}><ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{row.other.title}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{row.other.detail}</ListGroup.ItemDescription></ListGroup.ItemContent>
        <RowAmount tone={row.other.amount < 0 ? 'text-gain' : undefined} amount={formatMoney(row.other.amount, currency)}/></ListGroup.Item></View>)}
  </ListGroup> : <Text className="px-4 py-6 text-center font-normal text-muted">No Expenses</Text>;
  return { totals, list, count: (type?: string) => type ? inMonth.filter(row => row.type === type).length : inMonth.length };
}
