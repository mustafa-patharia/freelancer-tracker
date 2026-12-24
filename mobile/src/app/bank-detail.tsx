import { useState } from 'react';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import MoneyField from '../components/MoneyField';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { Alert as NativeAlert, Share, Text, View } from 'react-native';
import { bankLedger } from '../../../src/domain';
import { formatBankDetails } from '../../../src/domain/bankDetails';
import { readBankActivity } from '../../../src/data/repositories/bankActivity';
import { listCashExpenses } from '../../../src/data/repositories/cashExpenses';
import { getLegacyOpeningBalance } from '../../../src/data/repositories/settings';
import { accountLook, accountName } from '../lib/accounts';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { amountMinor, useForm } from '../lib/form';
import { useMoney } from '../lib/privacy';

export default function BankDetailScreen() {
  const formatMoney = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, repos } = useAppData();
  const refresh = useRefreshOnFocus();
  const form = useForm({ allocation: '' });
  const [limit,setLimit]=useState(25);
  const bank = repos.bankAccounts.getById(id);
  if (!bank) return <View className="p-4"><Text className="font-normal text-foreground">Account not found.</Text></View>;
  const ledger = bankLedger(bank, repos.payments.list(), listCashExpenses(db), repos.bankTransfers.list());
  const legacy = getLegacyOpeningBalance(db, bank.currency);
  const activity=readBankActivity(db,bank.id);
  const cash = bank.kind === 'cash', look = accountLook(bank, repos.bankAccounts.list());
  const uses = [['Use for Expenses', bank.use_for_expenses], ['Receive Invoice Payments', bank.receive_payments], ['Show on Dashboard', bank.show_on_dashboard]] as const;
  const details = [
    ['Account Holder', bank.holder], ['Bank', bank.bank_name], ['Currency', bank.currency],
    ['Account Number', bank.account_number], ['IFSC / SWIFT', bank.ifsc_swift], ['IBAN', bank.iban], ['UPI ID', bank.upi_id],
  ];
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <HeaderActions title={accountName(bank)} actions={[
      ...(cash ? [] : [{ icon: 'share', label: 'Share Bank Details', disabled: form.busy, onPress: () => void form.submit(async () => { await Share.share({ message: formatBankDetails(bank), title: 'Bank Details' }); }) } as const]),
      { icon: 'edit', label: cash ? 'Edit Cash' : 'Edit Bank Account', onPress: () => router.push({ pathname: '/bank', params: { id: bank.id } }) },
    ]} more={repos.bankAccounts.canDelete(bank.id) ? [{ label: 'Delete Account', danger: true, onPress: () => NativeAlert.alert('Delete Account?', 'This account will be removed.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void form.submit(() => { repos.bankAccounts.softDelete(bank.id); router.back(); }) },
    ]) }] : []}/>
    <Card className={look.card} art={look.pattern}><Card.Body className="gap-3">
      <Card.Description className="text-silver-300">Current Balance, {bank.currency}</Card.Description>
      <Text className="text-3xl font-display text-snow-500">{formatMoney(ledger.balance, bank.currency)}</Text>
      {([
        ['Opening Balance', bank.opening_balance], ['Received from Clients', ledger.received], ['Expenses Paid', ledger.spent],
        ['Transfers In', ledger.incoming], ['Transfers Out', ledger.outgoing],
      ] as const).map(([label, value]) => <View key={label} className="flex-row justify-between"><Text className="font-normal text-silver-300">{label}</Text><Text className="text-snow-500 font-medium">{formatMoney(value, bank.currency)}</Text></View>)}
    </Card.Body><Card.Footer className="pt-4">
      <LimeButton onPress={() => router.push({ pathname: '/transfer', params: { from: bank.id } })}>Transfer Funds</LimeButton>
    </Card.Footer></Card>
    {legacy !== 0 && <Card><Card.Body className="gap-3"><Card.Title>Assign Historical Money</Card.Title>
      <Card.Description>{formatMoney(legacy, bank.currency)} unassigned</Card.Description>
      <MoneyField label="Amount to Assign" currency={bank.currency} value={form.values.allocation} onChange={v=>form.change('allocation',v)} signed/>
      <Button isDisabled={form.busy || !form.values.allocation} onPress={() => void form.submit(async () => {
        await repos.bankAccounts.allocateLegacyOpening(bank.id, amountMinor(form.values.allocation)); form.change('allocation',''); refresh();
      })}>Assign to This Account</Button>
    </Card.Body></Card>}
    {!cash && <Card><Card.Body className="gap-3"><Card.Title>Payment Details</Card.Title>
      {details.filter(([, value]) => value).map(([label,value]) => <View key={label}><Text className="font-normal text-muted text-xs">{label}</Text><Text selectable className="text-foreground">{value}</Text></View>)}
    </Card.Body></Card>}
    <Card><Card.Body className="gap-3"><Card.Title>Account Settings</Card.Title>
      {uses.map(([label, value]) => <View key={label} className="flex-row justify-between"><Text className="font-normal text-muted">{label}</Text><Text className="font-medium text-foreground">{value ? 'On' : 'Off'}</Text></View>)}
    </Card.Body></Card>
    <Text className="font-display text-foreground text-xl">Account Activity</Text>
    {activity.length?<ListGroup>{activity.slice(0,limit).map((item,index)=><View key={item.key}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>{
      if(item.source==='invoice'&&repos.invoices.getById(item.sourceId))router.push({pathname:'/invoice-detail',params:{id:item.sourceId}});
      else if(item.source==='expense')router.push({pathname:'/expense',params:{id:item.sourceId}});
      else if(item.source==='legacy-expense')router.push({pathname:'/legacy-expense',params:{id:item.sourceId}});
      else if(item.source==='bill')router.push({pathname:'/bill-detail',params:{id:item.sourceId}});
      else if(item.source==='transfer')router.push('/transfers');
    }}><ListGroup.ItemContent><ListGroup.ItemTitle>{item.title}</ListGroup.ItemTitle><ListGroup.ItemDescription>{item.date}, {item.description}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className={item.change>0?'font-semibold text-gain':item.change<0?'font-semibold text-spend':'font-semibold text-foreground'}>{item.change>0?'+':''}{formatMoney(item.change,bank.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No transactions recorded for this account.</Text>}
    {activity.length>limit&&<Button variant="outline" onPress={()=>setLimit(n=>n+25)}>Show More Transactions</Button>}
    {!!form.error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </FormScroll>;
}
