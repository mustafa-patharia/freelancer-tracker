import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { Dropdown } from '../components/Dropdown';
import { EmptyState } from '../components/EmptyState';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { accountReport, bankLedger, calculateInvoice, CURRENCIES, remainingIn, spendingByCategory } from '../../../src/domain';
import { listCashExpenses } from '../../../src/data/repositories/cashExpenses';
import { accountName } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { useMoney } from '../lib/privacy';
import { openExpenses } from '../lib/open-expenses';

const monthName = (month: string) => new Date(month + '-01T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** One account, or every account in one currency together. Currencies are never added to each other. */
export default function ReportsScreen() {
  const formatMoney = useMoney();
  const { repos, db } = useAppData();
  useLiveData();
  const [choice, setChoice] = useState('');
  const accounts = repos.bankAccounts.list();
  if (!accounts.length) return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <EmptyState illustration="bank" title="No Accounts Yet" description="Reports show the money in your bank accounts and cash. Add the first one to begin." actionLabel="Add Account" onAction={() => router.push('/bank')}/>
  </ScrollView>;

  // Only currencies that have an account.
  const options = [
    ...accounts.map(account => ({ value: account.id, label: `${accountName(account)}, ${account.currency}` })),
    ...CURRENCIES.filter(currency => accounts.some(account => account.currency === currency)).map(currency => ({ value: currency as string, label: `All ${currency} Accounts` })),
  ];
  const value = options.some(option => option.value === choice) ? choice : options[0]!.value;
  const chosen = accounts.filter(account => account.id === value || account.currency === value), ids = new Set(chosen.map(account => account.id));
  const currency = chosen[0]!.currency, money = (amount: number) => formatMoney(amount, currency);
  const payments = repos.payments.list(), expenses = listCashExpenses(db), transfers = repos.bankTransfers.list();
  const report = accountReport(chosen, payments, expenses, transfers), { months } = report;
  const spending = months.length ? spendingByCategory(expenses.filter(row => row.bank_account_id && ids.has(row.bank_account_id)), repos.expenseCategories.list(), currency, months[0]!.month, months.at(-1)!.month) : [];
  const unpaid = repos.invoices.list().filter(invoice => ids.has(invoice.pay_to_bank_id) && calculateInvoice(invoice, payments).status !== 'PAID');
  const toCollect = unpaid.reduce((sum, invoice) => sum + (remainingIn(invoice, payments, currency) ?? 0), 0);
  // In every currency, because one without an account has no report of its own to show it in.
  const unassigned = CURRENCIES.map(code => ({ code, amount: expenses.filter(row => !row.bank_account_id && row.currency === code).reduce((sum, row) => sum + row.business + row.personal, 0) })).filter(row => row.amount);

  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Dropdown label="Report For" options={options} value={value} onChange={setChoice}/>
    <Card className="bg-ink-500"><Card.Body className="gap-3">
      <Text className="font-normal text-silver-300">Current Balance</Text>
      <Text className="font-display text-snow-500 text-3xl" adjustsFontSizeToFit numberOfLines={1}>{money(report.balance)}</Text>
      {([['Opening Balance', report.opening], ['Received from Clients', report.received], ['Transfers In', report.incoming], ['Freelance and Project Costs', -report.business], ['Personal Spending', -report.personal], ['Transfers Out', -report.outgoing]] as const)
        .filter(([label, amount]) => amount || !label.startsWith('Transfers')).map(([label, amount]) => <View key={label} className="flex-row justify-between gap-2"><Text className="flex-1 font-normal text-silver-300">{label}</Text><Text className="font-semibold text-snow-500">{money(amount || 0)}</Text></View>)}
    </Card.Body></Card>
    {chosen.length > 1 && <ListGroup>{chosen.map((account, index) => <View key={account.id}>{index > 0 && <Separator className="mx-4"/>}<ListGroup.Item accessibilityHint="Shows the report for this account" onPress={() => setChoice(account.id)}>
      <ListGroup.ItemContent><ListGroup.ItemTitle>{accountName(account)}</ListGroup.ItemTitle></ListGroup.ItemContent>
      <ListGroup.ItemSuffix><Text className="font-semibold text-foreground">{money(bankLedger(account, payments, expenses, transfers).balance)}</Text></ListGroup.ItemSuffix>
    </ListGroup.Item></View>)}</ListGroup>}
    {toCollect > 0 && <Card><Card.Body className="flex-row items-center justify-between gap-2"><View className="flex-1"><Card.Title>To Collect</Card.Title><Card.Description>From unpaid invoices, not in the balance yet</Card.Description></View><Text className="font-semibold text-foreground">{money(toCollect)}</Text></Card.Body></Card>}
    {unassigned.length > 0 && <Alert status="warning"><Alert.Indicator/><Alert.Content><Alert.Title>Spending Without an Account</Alert.Title><Alert.Description>{unassigned.map(row => formatMoney(row.amount, row.code)).join(', ')} of older spending is not in any report until it has an account.</Alert.Description><Button size="sm" variant="ghost" className="mt-3" onPress={openExpenses}>Open Expenses</Button></Alert.Content></Alert>}
    {spending.some(row => row.name) && <Card><Card.Body className="gap-2"><Card.Title>Spending by Category</Card.Title>{spending.map(row => <View key={row.name ?? ''} className="flex-row justify-between gap-2"><Text className="flex-1 font-normal text-muted">{row.name ?? 'No Category'}</Text><Text className="font-semibold text-foreground">{money(row.amount)}</Text></View>)}</Card.Body></Card>}
    <Text className="font-display text-foreground text-xl">Month by Month</Text>
    {!months.length && <Text className="font-normal text-muted">No money has moved here yet.</Text>}
    {months.slice().reverse().map(row => <Card key={row.month}><Card.Body className="gap-2"><Card.Title>{monthName(row.month)}</Card.Title>
      {([['Received from Clients', row.received], ['Transfers In', row.incoming], ['Freelance and Project Costs', -row.business], ['Personal Spending', -row.personal], ['Transfers Out', -row.outgoing]] as const)
        .filter(([, amount]) => amount).map(([label, amount]) => <View key={label} className="flex-row justify-between gap-2"><Text className="flex-1 font-normal text-muted">{label}</Text><Text className="font-semibold text-foreground">{money(amount)}</Text></View>)}
      <Separator/>
      <View className="flex-row justify-between gap-2"><Text className="flex-1 font-normal text-muted">Balance at Month End</Text><Text className="font-semibold text-foreground">{money(row.closing)}</Text></View>
    </Card.Body></Card>)}
    <Button variant="outline" onPress={() => router.push('/ledger')}>Money Flow Ledger</Button>
  </ScrollView>;
}
