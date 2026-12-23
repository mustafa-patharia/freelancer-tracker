import { useState } from 'react';
import MoneyField from '../components/MoneyField';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, ListGroup, Separator } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Share, Text, View } from 'react-native';
import { bankLedger, formatMoney } from '../../../src/domain';
import { formatBankDetails } from '../../../src/domain/bankDetails';
import { readBankActivity } from '../../../src/data/repositories/bankActivity';
import { listCashExpenses } from '../../../src/data/repositories/cashExpenses';
import { getLegacyOpeningBalance } from '../../../src/data/repositories/settings';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { amountMinor, useForm } from '../lib/form';

export default function BankDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, repos } = useAppData();
  const refresh = useRefreshOnFocus();
  const form = useForm({ allocation: '' });
  const [limit,setLimit]=useState(25);
  const bank = repos.bankAccounts.getById(id);
  if (!bank) return <View className="p-4"><Text className="font-normal text-foreground">Bank not found.</Text></View>;
  const ledger = bankLedger(bank, repos.payments.list(), listCashExpenses(db), repos.bankTransfers.list());
  const legacy = getLegacyOpeningBalance(db, bank.currency);
  const activity=readBankActivity(db,bank.id);
  const details = [
    ['Account holder', bank.holder], ['Bank', bank.bank_name], ['Currency', bank.currency],
    ['Account number', bank.account_number], ['IFSC / SWIFT', bank.ifsc_swift], ['IBAN', bank.iban], ['UPI ID', bank.upi_id],
  ];
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    <Stack.Screen options={{ title: bank.nickname || bank.bank_name }} />
    <Card className="bg-ink-500"><Card.Body className="gap-3">
      <Card.Description className="text-silver-300">Current balance · {bank.currency}</Card.Description>
      <Text className="text-3xl font-display text-snow-500">{formatMoney(ledger.balance, bank.currency)}</Text>
      {([
        ['Opening balance', bank.opening_balance], ['Received from clients', ledger.received], ['Expenses paid', ledger.spent],
        ['Transfers in', ledger.incoming], ['Transfers out', ledger.outgoing],
      ] as const).map(([label, value]) => <View key={label} className="flex-row justify-between"><Text className="font-normal text-silver-300">{label}</Text><Text className="text-snow-500 font-medium">{formatMoney(value, bank.currency)}</Text></View>)}
    </Card.Body><Card.Footer className="gap-2">
      <Button onPress={() => router.push({ pathname: '/transfer', params: { from: bank.id } })}>Transfer funds</Button>
      <Button variant="tertiary" className="bg-ink-400" isDisabled={form.busy} onPress={() => void form.submit(async () => { await Share.share({ message: formatBankDetails(bank), title: 'Bank details' }); })}><Button.Label className="text-snow-500">Share bank details</Button.Label></Button>
    </Card.Footer></Card>
    {legacy !== 0 && <Card><Card.Body className="gap-3"><Card.Title>Assign historical money</Card.Title>
      <Card.Description>{formatMoney(legacy, bank.currency)} unassigned</Card.Description>
      <MoneyField label="Amount to assign" currency={bank.currency} value={form.values.allocation} onChange={v=>form.change('allocation',v)} signed/>
      <Button isDisabled={form.busy || !form.values.allocation} onPress={() => void form.submit(async () => {
        await repos.bankAccounts.allocateLegacyOpening(bank.id, amountMinor(form.values.allocation)); form.change('allocation',''); refresh();
      })}>Assign to this account</Button>
    </Card.Body></Card>}
    <Card><Card.Body className="gap-3"><Card.Title>Payment details</Card.Title>
      {details.filter(([, value]) => value).map(([label,value]) => <View key={label}><Text className="font-normal text-muted text-xs">{label}</Text><Text selectable className="text-foreground">{value}</Text></View>)}
      <Text className="font-normal text-muted">{bank.show_on_dashboard ? 'Visible on dashboard' : 'Hidden from dashboard'}</Text>
    </Card.Body></Card>
    <Text className="font-display text-foreground text-xl">Account activity</Text>
    {activity.length?<ListGroup>{activity.slice(0,limit).map((item,index)=><View key={item.key}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>{
      if(item.source==='invoice'&&repos.invoices.getById(item.sourceId))router.push({pathname:'/invoice-detail',params:{id:item.sourceId}});
      else if(item.source==='expense')router.push({pathname:'/expense',params:{id:item.sourceId}});
      else if(item.source==='legacy-expense')router.push({pathname:'/legacy-expense',params:{id:item.sourceId}});
      else if(item.source==='bill')router.push({pathname:'/bill-detail',params:{id:item.sourceId}});
      else if(item.source==='transfer')router.push('/transfers');
    }}><ListGroup.ItemContent><ListGroup.ItemTitle>{item.title}</ListGroup.ItemTitle><ListGroup.ItemDescription>{item.date} · {item.description}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className={item.change>0?'font-semibold text-lime-900':item.change<0?'font-semibold text-orange-800':'font-semibold text-foreground'}>{item.change>0?'+':''}{formatMoney(item.change,bank.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No transactions recorded for this bank.</Text>}
    {activity.length>limit&&<Button variant="outline" onPress={()=>setLimit(n=>n+25)}>Show more transactions</Button>}
    {!!form.error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button variant="outline" onPress={() => router.push({ pathname: '/bank', params: { id: bank.id } })}>Edit bank account</Button>
    {repos.bankAccounts.canDelete(bank.id) && <Button variant="danger-soft" onPress={() => NativeAlert.alert('Delete account?', 'This account will be removed.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void form.submit(() => { repos.bankAccounts.softDelete(bank.id); router.back(); }) },
    ])}>Delete bank account</Button>}
  </ScrollView>;
}
