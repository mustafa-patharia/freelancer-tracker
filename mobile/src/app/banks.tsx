import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Button, Card, ListGroup, Separator } from 'heroui-native';
import { ScrollView, View, Text } from 'react-native';
import { bankLedger, formatMoney } from '../../../src/domain';
import { listCashExpenses } from '../../../src/data/repositories/cashExpenses';
import { listLegacyOpeningBalances } from '../../../src/data/repositories/settings';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';

export default function BanksScreen() {
  const { repos, db } = useAppData();
  useRefreshOnFocus();
  const rows = repos.bankAccounts.list();
  const payments = repos.payments.list(), expenses = listCashExpenses(db), transfers = repos.bankTransfers.list();
  const legacy = listLegacyOpeningBalances(db);
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    {(rows.length>0)&&<Button onPress={() => router.push('/bank')}>Add bank account</Button>}
    {legacy.length > 0 && <Card><Card.Body><Card.Title>Unassigned opening balances</Card.Title>
      <Card.Description>{legacy.map(item => formatMoney(item.amount, item.currency)).join(' · ')}</Card.Description>
      <Card.Description>Open a matching bank to assign the historical balance.</Card.Description>
    </Card.Body></Card>}
    {rows.length === 0 ? <EmptyState illustration="bank" title="Your first bank account" description="Set an opening balance and start tracking money coming in and going out." icon="money" tone="lime-soft" actionLabel="Add bank account" onAction={()=>router.push('/bank')} /> : <ListGroup>
      {rows.map((bank, index) => <View key={bank.id}>{index > 0 && <Separator />}
        <ListGroup.Item onPress={() => router.push({ pathname: '/bank-detail', params: { id: bank.id } })}>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>{bank.nickname || bank.bank_name}</ListGroup.ItemTitle>
            <ListGroup.ItemDescription>{bank.currency} · {bank.show_on_dashboard ? 'On dashboard' : 'Hidden'}</ListGroup.ItemDescription>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix><Text className="font-medium text-foreground">{formatMoney(bankLedger(bank, payments, expenses, transfers).balance, bank.currency)}</Text></ListGroup.ItemSuffix>
        </ListGroup.Item>
      </View>)}
    </ListGroup>}
  </ScrollView>;
}
