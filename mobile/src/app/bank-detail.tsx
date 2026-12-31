import { useState } from 'react';
import { AccountUses } from '../components/AccountUses';
import { FormScroll } from '../components/FormScroll';
import { Section } from '../components/Section';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import MoneyField from '../components/MoneyField';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { RowAmount } from '../components/RowEnd';
import { Share, View } from 'react-native';
import { Text } from '../components/Text';
import { bankLedger } from '../../../src/domain';
import { formatBankDetails } from '../../../src/domain/bankDetails';
import { readBankActivity } from '../../../src/data/repositories/bankActivity';
import { listCashExpenses } from '../../../src/data/repositories/cashExpenses';
import { defaultAccountKey, getLegacyOpeningBalance } from '../../../src/data/repositories/settings';
import { accountLook, accountName } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { amountMinor, useForm } from '../lib/form';
import { useMoney } from '../lib/privacy';
import { showPopUp } from '../lib/pop-up';
import { showDate } from '../lib/dates';

export default function BankDetailScreen() {
  const formatMoney = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, repos } = useAppData();
  useLiveData();
  const form = useForm({ allocation: '' });
  const [limit,setLimit]=useState(25);
  const bank = repos.bankAccounts.getById(id);
  if (!bank) return <View className="p-4"><Text className="font-normal text-foreground">Account not found.</Text></View>;
  const ledger = bankLedger(bank, repos.payments.list(), listCashExpenses(db), repos.bankTransfers.list());
  const legacy = getLegacyOpeningBalance(db, bank.currency);
  const activity=readBankActivity(db,bank.id),checked=repos.accountChecks.list(bank.id)[0],usualKey=defaultAccountKey(bank.currency);
  const cash = bank.kind === 'cash', look = accountLook(bank, repos.bankAccounts.list());
  const details = [
    ['Account Holder', bank.holder], ['Bank', bank.bank_name], ['Currency', bank.currency],
    ['Account Number', bank.account_number], ['IFSC / SWIFT', bank.ifsc_swift], ['IBAN', bank.iban], ['UPI ID', bank.upi_id],
  ];
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions title={accountName(bank)} actions={[
      ...(cash ? [] : [{ icon: 'share', label: 'Share Bank Details', disabled: form.busy, onPress: () => void form.submit(async () => { await Share.share({ message: formatBankDetails(bank), title: 'Bank Details' }); }) } as const]),
      { icon: 'edit', label: cash ? 'Edit Cash' : 'Edit Bank Account', onPress: () => router.push({ pathname: '/bank', params: { id: bank.id } }) },
    ]} more={repos.bankAccounts.canDelete(bank.id) ? [{ label: 'Delete Account', danger: true, onPress: () => showPopUp('Delete Account', 'This account will be removed.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void form.submit(() => { repos.bankAccounts.softDelete(bank.id); router.back(); }) },
    ]) }] : []}/>
    <Card className={look.card} art={look.pattern}><Card.Body className="gap-3">
      <Card.Description className="text-silver-300">Current Balance, {bank.currency}</Card.Description>
      <Text className="text-3xl font-display text-snow-500">{formatMoney(ledger.balance, bank.currency)}</Text>
      {([
        ['Opening Balance', bank.opening_balance], ['Client Payments', ledger.received], ['Other Income', ledger.income], ['Expenses Paid', ledger.spent],
        ['Repayments and Advances', ledger.from_others], ['Recoverable Expenses', ledger.for_others], ['Transfers In', ledger.incoming], ['Transfers Out', ledger.outgoing],
      ] as const).filter(([label, value]) => value || !['Other Income', 'Repayments and Advances', 'Recoverable Expenses'].includes(label)).map(([label, value]) => <View key={label} className="flex-row justify-between"><Text className="font-normal text-silver-300">{label}</Text><Text className="text-snow-500 font-medium">{formatMoney(value, bank.currency)}</Text></View>)}
    </Card.Body><Card.Footer className="pt-4">
      <LimeButton onPress={() => router.push({ pathname: '/transfer', params: { from: bank.id } })}>Transfer Funds</LimeButton>
    </Card.Footer></Card>
    <ListGroup>
      <ListGroup.Item className="min-h-16" onPress={() => router.push({ pathname: '/account-check', params: { id: bank.id } })}>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{cash ? 'Cash Count' : 'Reconciliation'}</ListGroup.ItemTitle><ListGroup.ItemDescription>{checked ? `Last checked on ${showDate(checked.check_date)}` : cash ? 'See if the cash you hold matches' : 'See if your bank app shows the same balance'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
      </ListGroup.Item><Separator className="mx-4"/>
      <ListGroup.Item className="min-h-16" onPress={() => router.push({ pathname: '/money-in', params: { bank: bank.id } })}>
        <ListGroup.ItemContent><ListGroup.ItemTitle>Record Credit</ListGroup.ItemTitle><ListGroup.ItemDescription>A refund, repayment, interest or other income</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
      </ListGroup.Item>
    </ListGroup>
    {legacy !== 0 && <Card><Card.Body className="gap-3"><Card.Title>Assign Historical Money</Card.Title>
      <Card.Description>{formatMoney(legacy, bank.currency)} unassigned</Card.Description>
      <MoneyField label="Amount to Assign" currency={bank.currency} value={form.values.allocation} onChange={v=>form.change('allocation',v)} signed/>
      <Button isDisabled={form.busy || !form.values.allocation} onPress={() => void form.submit(async () => {
        await repos.bankAccounts.allocateLegacyOpening(bank.id, amountMinor(form.values.allocation)); form.change('allocation','');
      })}>Assign to This Account</Button>
    </Card.Body></Card>}
    {!cash && <Card><Card.Body className="gap-3"><Card.Title>Payment Details</Card.Title>
      {details.filter(([, value]) => value).map(([label,value]) => <View key={label}><Text className="font-normal text-muted text-xs">{label}</Text><Text selectable className="text-foreground">{value}</Text></View>)}
    </Card.Body></Card>}
    <Card><Card.Body className="gap-4"><Card.Title>Account Settings</Card.Title>
      <AccountUses values={{ use_for_expenses: bank.use_for_expenses, receive_payments: bank.receive_payments, show_on_dashboard: bank.show_on_dashboard, ...(bank.use_for_expenses ? { usual: repos.settings.get(usualKey) === bank.id ? 1 : 0 } : {}) }}
        onChange={(use, value) => { if (use === 'usual') repos.settings.set(usualKey, value ? bank.id : null); else repos.bankAccounts.update(bank.id, { [use]: value }); }}/>
    </Card.Body></Card>
    <Section title="Account Activity">
    {activity.length?<ListGroup>{activity.slice(0,limit).map((item,index)=><View key={item.key}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>{
      if(item.source==='invoice'&&repos.invoices.getById(item.sourceId))router.push({pathname:'/invoice-detail',params:{id:item.sourceId}});
      else if(item.source==='expense')router.push({pathname:'/expense-detail',params:{id:item.sourceId}});
      else if(item.source==='legacy-expense')router.push({pathname:'/legacy-expense',params:{id:item.sourceId}});
      else if(item.source==='bill')router.push({pathname:'/bill-detail',params:{id:item.sourceId}});
      else if(item.source==='transfer')router.push('/transfers');
      else if(item.source==='money-in')router.push({pathname:'/money-in',params:{id:item.sourceId}});
    }}><ListGroup.ItemContent><ListGroup.ItemTitle>{item.title}</ListGroup.ItemTitle><ListGroup.ItemDescription>{showDate(item.date)}, {item.description}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount tone={item.change>0?'text-gain':item.change<0?'text-spend':undefined} amount={(item.change>0?'+':'')+formatMoney(item.change,bank.currency)}/></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No transactions recorded for this account.</Text>}
    {activity.length>limit&&<Button variant="outline" onPress={()=>setLimit(n=>n+25)}>Show More Transactions</Button>}
    </Section>
    {!!form.error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </FormScroll>;
}
