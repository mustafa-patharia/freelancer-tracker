import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Label, Select, Separator, Chip } from 'heroui-native';
import { Card, ListGroup } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { bankLedger, calculateMonthlyReport, financialOverview, spendingByCategory, CURRENCIES, CURRENCY_INFO, type Currency } from '../../../src/domain';
import { getHomeCurrency, getLegacyOpeningBalance } from '../../../src/data/repositories/settings';
import { readMoneyJournal } from '../../../src/data/repositories/moneyJournal';
import { listCashExpenses } from '../../../src/data/repositories/cashExpenses';
import { useAppData,useRefreshOnFocus } from '../lib/app-data';
import { selectedOption, today } from '../lib/form';
import { useMoney } from '../lib/privacy';
export default function ReportsScreen(){
  const formatMoney = useMoney();
 const {repos,db}=useAppData();useRefreshOnFocus();
 const [currency,setCurrency]=useState<Currency>(getHomeCurrency(db));
 const banks=repos.bankAccounts.list().filter(b=>b.currency===currency),payments=repos.payments.list(),expenses=listCashExpenses(db),transfers=repos.bankTransfers.list();
 const month=today().slice(0,7),first=repos.settings.get('first_month_tracked')||[...expenses.map(e=>e.month),...payments.flatMap(p=>p.date_received?[p.date_received.slice(0,7)]:[]),...transfers.map(t=>t.transfer_date.slice(0,7)),month].sort()[0];
 const monthly=calculateMonthlyReport(first,month,currency,banks.reduce((n,b)=>n+b.opening_balance,0)+getLegacyOpeningBalance(db,currency),payments,expenses);
 const sums=monthly.reduce((s,m)=>({income:s.income+m.income,business:s.business+m.business_expenses,personal:s.personal+m.personal_expenses}),{income:0,business:0,personal:0});
 const overview=financialOverview(readMoneyJournal(db)).find(row=>row.currency===currency);
 const spending=spendingByCategory(expenses,repos.expenseCategories.list(),currency,first,month);
 const options=CURRENCIES.map(value=>({value,label:CURRENCY_INFO[value].symbol+' '+value}));
 return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
 <View className="gap-2"><Label>Report Currency</Label><Select value={selectedOption(options,currency)} onValueChange={o=>{if(o&&!Array.isArray(o))setCurrency(o.value as Currency);}} presentation="dialog"><Select.Trigger><Select.Value placeholder="Currency"/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog">{options.map(o=><Select.Item key={o.value} {...o}/>)}</Select.Content></Select.Portal></Select></View>
 <Card className="bg-ink-500"><Card.Body className="gap-3"><Text className="font-normal text-silver-300">Net cash receipts less spending since {first}</Text><Text className="font-display text-snow-500 text-3xl" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(sums.income-sums.business-sums.personal,currency)}</Text>{([['Received',sums.income],['Freelance and Project Costs',sums.business],['Personal Spending',sums.personal]] as const).map(([label,value])=><View className="flex-row justify-between gap-2" key={label}><Text className="font-normal text-silver-300 flex-1">{label}</Text><Text className="font-semibold text-snow-500">{formatMoney(value,currency)}</Text></View>)}</Card.Body></Card>
 <Card><Card.Body className="gap-2"><Card.Title>Financial Snapshot</Card.Title>{([['Total Balance',overview?.cash??0],['Accounts Receivable',overview?.receivable??0],['Accounts Payable',overview?.payable??0],['Customer Credit',overview?.customerCredit??0],['Unassigned Opening Balance',getLegacyOpeningBalance(db,currency)]] as const).map(([label,value])=><View key={label} className="flex-row justify-between gap-2"><Text className="font-normal text-muted flex-1">{label}</Text><Text className="font-semibold text-foreground">{formatMoney(value,currency)}</Text></View>)}</Card.Body></Card>
 {spending.some(row=>row.name)&&<Card><Card.Body className="gap-2"><Card.Title>Spending by Category</Card.Title>{spending.map(row=><View key={row.name??''} className="flex-row justify-between gap-2"><Text className="font-normal text-muted flex-1">{row.name??'No Category'}</Text><Text className="font-semibold text-foreground">{formatMoney(row.amount,currency)}</Text></View>)}</Card.Body></Card>}
 <Text className="font-display text-foreground text-xl">Payment Method Balances</Text>
 {banks.length?<ListGroup>{banks.map((b,index)=><View key={b.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/bank-detail',params:{id:b.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{b.nickname||b.bank_name}</ListGroup.ItemTitle><ListGroup.ItemDescription>{b.show_on_dashboard?'On dashboard':'Hidden on dashboard'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-semibold text-foreground">{formatMoney(bankLedger(b,payments,expenses,transfers).balance,currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No accounts in this currency.</Text>}
 <Text className="font-display text-foreground text-xl">Monthly Cash Flow</Text>
 {monthly.slice().reverse().map(m=>{const incoming=transfers.filter(t=>t.to_currency===currency&&t.transfer_date.slice(0,7)===m.month).reduce((sum,t)=>sum+t.received_amount,0);const outgoing=transfers.filter(t=>t.from_currency===currency&&t.transfer_date.slice(0,7)===m.month).reduce((sum,t)=>sum+t.sent_amount,0);return <Card key={m.month}><Card.Body className="gap-2"><View className="flex-row justify-between"><Card.Title>{m.month}</Card.Title>{m.status!=='–'&&<Chip variant="soft" color={m.status==='On track'?'success':'warning'}>{m.status}</Chip>}</View>{([['Receipts',m.income],['Expenses Paid',m.expenses],['Transfers In',incoming],['Transfers Out',outgoing],['Net Cash Movement',m.left_over+incoming-outgoing]] as const).map(([label,value])=><View className="flex-row justify-between" key={label}><Text className="text-muted font-normal">{label}</Text><Text className="font-semibold text-foreground">{formatMoney(value,currency)}</Text></View>)}</Card.Body></Card>})}
 <Button variant="outline" onPress={()=>router.push('/ledger')}>Money Flow Ledger</Button>
 </ScrollView>;
}
