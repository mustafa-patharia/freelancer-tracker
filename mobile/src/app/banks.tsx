import { EmptyState } from '../components/EmptyState';
import { Section } from '../components/Section';
import { HeaderActions } from '../components/HeaderActions';
import { ListScreen } from '../components/ListScreen';
import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { Card, ListGroup } from '../components/surfaces';
import { RowAmount } from '../components/RowEnd';
import { View } from 'react-native';
import { bankLedger } from '../../../src/domain';
import { listCashExpenses } from '../../../src/data/repositories/cashExpenses';
import { listLegacyOpeningBalances } from '../../../src/data/repositories/settings';
import { accountName } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { useMoney } from '../lib/privacy';

export default function BanksScreen() {
  const formatMoney = useMoney();
  const { repos, db } = useAppData();
  useLiveData();
  const rows = repos.bankAccounts.list();
  const payments = repos.payments.list(), expenses = listCashExpenses(db), transfers = repos.bankTransfers.list();
  const legacy = listLegacyOpeningBalances(db);
  return <ListScreen add={rows.length>0&&{label:'Add Account',onPress:() => router.push('/bank')}}>
    <HeaderActions actions={[{ icon: 'reorder', label: 'Reorder Dashboard Cards', onPress: () => router.push('/dashboard-card-order') }]} />
    {legacy.length > 0 && <Card><Card.Body><Card.Title>Unassigned Opening Balances</Card.Title>
      <Card.Description>{legacy.map(item => formatMoney(item.amount, item.currency)).join(', ')}</Card.Description>
      <Card.Description>Open a matching account to assign the historical balance.</Card.Description>
    </Card.Body></Card>}
    {rows.length === 0 ? <EmptyState illustration="bank" title="No Accounts" description="Add a bank account or your cash, set what is in it now, and track money coming in and going out." actionLabel="Add Account" onAction={()=>router.push('/bank')} /> : ([['Bank Accounts', 'bank'], ['Cash', 'cash']] as const).map(([title, kind]) => { const group = rows.filter(row => row.kind === kind); return group.length > 0 && <Section key={kind} title={title}><ListGroup>
      {group.map((bank, index) => <View key={bank.id}>{index > 0 && <Separator className="mx-4"/>}
        <ListGroup.Item onPress={() => router.push({ pathname: '/bank-detail', params: { id: bank.id } })}>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>{accountName(bank)}</ListGroup.ItemTitle>
            <ListGroup.ItemDescription>{bank.currency}, {bank.show_on_dashboard ? 'On dashboard' : 'Hidden'}</ListGroup.ItemDescription>
          </ListGroup.ItemContent>
          <RowAmount amount={formatMoney(bankLedger(bank, payments, expenses, transfers).balance, bank.currency)}/>
        </ListGroup.Item>
      </View>)}
    </ListGroup></Section>; })}
    {(rows.length > 1 || transfers.length > 0) && <ListGroup><ListGroup.Item onPress={() => router.push('/transfers')}>
      <ListGroup.ItemContent>
        <ListGroup.ItemTitle>Transfers</ListGroup.ItemTitle>
        <ListGroup.ItemDescription>Money moved between your accounts</ListGroup.ItemDescription>
      </ListGroup.ItemContent>
      <ListGroup.ItemSuffix/>
    </ListGroup.Item></ListGroup>}
  </ListScreen>;
}
