import { AmountsToggle } from '../../components/AmountsToggle';
import { useTabBarSpace } from '../../components/TabBarFade';
import { SearchFilter } from '../../components/SearchFilter';
import { EmptyState } from '../../components/EmptyState';
import { memo, useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Avatar, Button, Chip, Separator, Tabs } from 'heroui-native';
import { Card, ListGroup } from '../../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ExpenseItemRow, InvoiceRow, PaymentRow } from '../../../../src/data/types';
import { calculateInvoice, CURRENCIES } from '../../../../src/domain';
import { accountName } from '../../lib/accounts';
import { applyFilters, inPeriod, optionsIn, PERIODS, type FilterGroup, type FilterValues } from '../../lib/filters';
import { counted, statusLabel } from '../../lib/form';
import { useAppData } from '../../lib/app-data';
import { useBackgroundVersion } from '../../lib/live';
import { useMoney } from '../../lib/privacy';

// The rows are memoized, so typing or filtering draws only the ones that come and go.
const InvoiceItem=memo(function InvoiceItem({invoice,calc,customer,project,first}:{invoice:InvoiceRow;calc:ReturnType<typeof calculateInvoice>;customer:string;project?:string;first:boolean}){
  const formatMoney=useMoney();
  const initials=customer.split(/\s+/).slice(0,2).map(w=>w[0]).join('');
  return <View>{!first&&<Separator className="ml-16 mr-3"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}>
    <ListGroup.ItemPrefix><Avatar size="sm" className={calc.status==='PAID'?'bg-success-soft':'bg-warning-soft'}><Avatar.Fallback className={calc.status==='PAID'?'text-on-lime':'text-on-orange'}>{initials}</Avatar.Fallback></Avatar></ListGroup.ItemPrefix>
    <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{customer}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{invoice.code}{project?', '+project:''}</ListGroup.ItemDescription></ListGroup.ItemContent>
    <ListGroup.ItemSuffix><View className="items-end gap-1"><Text className="font-semibold text-foreground" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(invoice.billed_amount,invoice.currency)}</Text><Chip variant="soft" size="sm" color={calc.status==='PAID'?'success':'warning'}>{calc.status==='PAID'?'Paid':calc.status==='PARTIALLY PAID'?'Partial':calc.status==='RECEIVED'?'Received':'Unpaid'}</Chip></View></ListGroup.ItemSuffix>
  </ListGroup.Item></View>
});

const PaymentItem=memo(function PaymentItem({payment,title,first}:{payment:PaymentRow;title:string;first:boolean}){
  const formatMoney=useMoney();
  return <View>{!first&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:payment.invoice_id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{title}</ListGroup.ItemTitle><ListGroup.ItemDescription>{payment.code}, {payment.date_received??'Pending'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><View className="items-end gap-1"><Text className="text-foreground font-semibold">{formatMoney(payment.amount,payment.currency)}</Text><Chip variant="soft" size="sm" color={payment.status==='Received'&&!payment.voided_at&&!payment.reverses_payment_id?'success':'warning'}>{payment.voided_at?'Voided':payment.reverses_payment_id?'Reversal':payment.status}</Chip></View></ListGroup.ItemSuffix></ListGroup.Item></View>;
});

const ExpenseItem=memo(function ExpenseItem({expense,details,first}:{expense:ExpenseItemRow;details:string;first:boolean}){
  const formatMoney=useMoney();
  return <View>{!first&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/expense',params:{id:expense.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{expense.description}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={2}>{details}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="text-spend font-semibold">{formatMoney(expense.amount,expense.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>;
});

const SECTIONS=['Invoices','Payments','Expenses'] as const;
const KINDS={freelance:'Freelance',project:'Project',personal:'Personal'} as const;

/** Money in and out: what clients owe, what they paid, and what was spent. `section` opens one of them, and `at` lets the same one be opened again. */
export default function MoneyScreen(){
  const formatMoney = useMoney();
  const tabBarSpace=useTabBarSpace();
  const {repos}=useAppData(),version=useBackgroundVersion();
  const params=useLocalSearchParams<{section?:string;at?:string}>(),[opened,setOpened]=useState('');
  const [section,setSection]=useState<typeof SECTIONS[number]>('Invoices'),[filter,setFilter]=useState('All'),[query,setQuery]=useState('');
  const [chosen,setChosen]=useState<Record<string,FilterValues>>({});
  const wanted=SECTIONS.find(name=>name===params.section);
  if(wanted&&params.at&&params.at!==opened){setOpened(params.at);setSection(wanted);setFilter('All');}
  // Read again when something is saved, not on every letter typed or filter tapped.
  const {payments,invoices,customers,invoiceRows,customersFor,accounts,customerOf,projects,expenses,months,categories}=useMemo(()=>{
    const payments=repos.payments.list(),invoices=repos.invoices.list(),customers=new Map(repos.customers.list().map(c=>[c.id,c.client_name]));
    return {payments,invoices,customers,version,
      invoiceRows:invoices.map(invoice=>({invoice,calc:calculateInvoice(invoice,payments)})),
      customersFor:new Map(invoices.map(i=>[i.id,customers.get(i.customer_id)??'Customer'])),
      accounts:new Map(repos.bankAccounts.list().map(account=>[account.id,accountName(account)])),
      customerOf:new Map(invoices.map(i=>[i.id,i.customer_id])),
      projects:new Map(repos.projects.list().map(p=>[p.id,p.name])),
      expenses:repos.expenseItems.list(),months:repos.expenses.list(),categories:new Map(repos.expenseCategories.list().map(c=>[c.id,c.name]))};
  },[repos,version]);
  const q=query.toLowerCase().trim();
  const matches=(text:string)=>text.toLowerCase().includes(q);
  const invoiceGroups:FilterGroup<typeof invoiceRows[number]>[]=[
    {key:'customer',label:'Customer',options:optionsIn(invoices.map(i=>i.customer_id),id=>customers.get(id)??'Customer'),test:({invoice},value)=>invoice.customer_id===value},
    {key:'date',label:'Invoice Date',options:PERIODS,test:({invoice},value)=>inPeriod(invoice.invoice_date,value)},
    {key:'kind',label:'Billed For',options:[{value:'project',label:'Project'},{value:'service',label:'Service'}],test:({invoice},value)=>value==='project'?!!invoice.project_id:invoice.service_ids.length>0},
    {key:'currency',label:'Currency',options:optionsIn(invoices.map(i=>i.currency)),test:({invoice},value)=>invoice.currency===value},
  ];
  const paymentGroups:FilterGroup<typeof payments[number]>[]=[
    {key:'customer',label:'Customer',options:optionsIn(payments.map(p=>customerOf.get(p.invoice_id)),id=>customers.get(id)??'Customer'),test:(p,value)=>customerOf.get(p.invoice_id)===value},
    {key:'account',label:'Payment Method',options:optionsIn(payments.map(p=>p.bank_account_id),id=>accounts.get(id)??'Account'),test:(p,value)=>p.bank_account_id===value},
    {key:'date',label:'Date Received',options:PERIODS,test:(p,value)=>inPeriod(p.date_received,value)},
    {key:'currency',label:'Currency',options:optionsIn(payments.map(p=>p.currency)),test:(p,value)=>p.currency===value},
  ];
  const expenseGroups:FilterGroup<typeof expenses[number]>[]=[
    {key:'category',label:'Category',options:optionsIn(expenses.map(e=>e.category_id),id=>categories.get(id)??'Category'),test:(e,value)=>e.category_id===value},
    {key:'account',label:'Paid From',options:optionsIn(expenses.map(e=>e.bank_account_id),id=>accounts.get(id)??'Account'),test:(e,value)=>e.bank_account_id===value},
    {key:'project',label:'Project',options:optionsIn(expenses.map(e=>e.project_id),id=>projects.get(id)??'Project'),test:(e,value)=>e.project_id===value},
    {key:'date',label:'Date',options:PERIODS,test:(e,value)=>inPeriod(e.expense_date,value)},
    {key:'currency',label:'Currency',options:optionsIn(expenses.map(e=>e.currency)),test:(e,value)=>e.currency===value},
  ];
  const values=chosen[section]??{};
  const setValues=(next:FilterValues)=>setChosen(all=>({...all,[section]:next}));
  const clear=()=>{setFilter('All');setValues({});setQuery('');};
  const base=applyFilters(invoiceRows.filter(({invoice})=>matches(invoice.code+' '+(customersFor.get(invoice.id)??''))),invoiceGroups,section==='Invoices'?values:{});
  const visible=base.filter(({calc})=>filter==='All'||calc.status===filter||filter==='UNPAID'&&calc.status==='RECEIVED');
  const pBase=applyFilters(payments.filter(p=>matches(p.code+' '+(customersFor.get(p.invoice_id)??''))),paymentGroups,section==='Payments'?values:{});
  const paymentRows=pBase.filter(p=>filter==='All'||filter===p.status);
  const detailsOf=(e:ExpenseItemRow)=>[e.expense_date,categories.get(e.category_id??''),e.project_id&&projects.get(e.project_id),accounts.get(e.bank_account_id)].filter(Boolean).join(', ');
  const eBase=applyFilters(expenses.filter(e=>matches(e.description+' '+detailsOf(e))),expenseGroups,section==='Expenses'?values:{});
  const expenseRows=eBase.filter(e=>filter==='All'||filter===KINDS[e.kind]);
  // Old monthly totals have no day, type or category, so they show only while nothing narrows the list.
  const monthRows=filter==='All'&&!q&&!Object.values(values).some(chosen=>chosen.length)?months:[];
  const invoiceFilters=['All','UNPAID','PARTIALLY PAID','PAID'],paymentFilters=['All','Received','Pending'],expenseFilters=['All',...Object.values(KINDS)];
  const receivables=visible.filter(r=>r.calc.status!=='PAID'),paid=visible.filter(r=>r.calc.status==='PAID');
  return <SafeAreaView edges={['top']} style={{flex:1}}>
    <ScrollView contentContainerClassName="px-5 pt-5 gap-4" contentContainerStyle={{paddingBottom:tabBarSpace}} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View className="flex-row justify-between items-end"><Text accessibilityRole="header" className="font-display text-foreground text-[34px]">Money</Text><AmountsToggle className="bg-tint-neutral"/></View>
      <Tabs value={section} onValueChange={v=>{setSection(v as typeof section);setFilter('All');}}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>{SECTIONS.map(v=><Tabs.Trigger key={v} value={v} className="flex-1 h-11"><Tabs.Label>{v}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>
      {section==='Invoices'
        ?<SearchFilter query={query} onQuery={setQuery} placeholder="Search Invoices" groups={invoiceGroups} values={values} onValues={setValues} result={counted(visible.length,'Invoice')}/>
        :section==='Expenses'?<SearchFilter query={query} onQuery={setQuery} placeholder="Search Expenses" groups={expenseGroups} values={values} onValues={setValues} result={counted(expenseRows.length,'Expense')}/>
        :<SearchFilter query={query} onQuery={setQuery} placeholder="Search Payments" groups={paymentGroups} values={values} onValues={setValues} result={counted(paymentRows.length,'Payment')}/>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">{(section==='Invoices'?invoiceFilters:section==='Expenses'?expenseFilters:paymentFilters).map(v=>{
        const count=section==='Invoices'?base.filter(({calc})=>v==='All'||calc.status===v||v==='UNPAID'&&calc.status==='RECEIVED').length:section==='Expenses'?eBase.filter(e=>v==='All'||KINDS[e.kind]===v).length:pBase.filter(p=>v==='All'||p.status===v).length;
        return <Button key={v} size="sm" variant="outline" accessibilityState={{selected:v===filter}} className={v===filter?'bg-accent border-accent':undefined} onPress={()=>setFilter(v)}><Button.Label className={v===filter?'text-accent-foreground':'text-foreground'}>{statusLabel(v)} {count}</Button.Label></Button>
      })}</ScrollView>
      {section==='Invoices'?<>
        {!visible.length&&<EmptyState illustration={invoices.length?'search':'invoice'} title={invoices.length?'No Matching Invoices':'Your First Invoice'} description={invoices.length?'Try a different search or filter.':'Bill your client and track the payment when it arrives.'} actionVariant={invoices.length?'outline':'primary'} actionLabel={invoices.length?'Clear Filters':'New Invoice'} onAction={()=>{if(invoices.length){clear();}else router.push('/invoice');}}/>}
        {receivables.length>0&&<Card className="bg-tint-orange p-5"><Card.Body className="gap-3"><Text className="font-medium text-on-orange">To Collect</Text>{CURRENCIES.filter(c=>receivables.some(r=>r.calc.paid_currency===c)).map(c=><View key={c} className="gap-1"><Text className="text-xs font-normal text-on-orange">{c}</Text><Text className="font-display text-on-orange text-[30px]" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(receivables.filter(r=>r.calc.paid_currency===c).reduce((sum,r)=>sum+r.calc.receivable,0),c)}</Text></View>)}</Card.Body></Card>}
        {[{label:'To Collect',rows:receivables},{label:'Paid',rows:paid}].filter(g=>g.rows.length>0).map(group=><View key={group.label} className="gap-2">{group.label==='Paid'&&<Text className="font-display text-foreground text-xl">Paid</Text>}<ListGroup>{group.rows.map(({invoice,calc},index)=><InvoiceItem key={invoice.id} first={index===0} invoice={invoice} calc={calc} customer={customersFor.get(invoice.id)??'Customer'} project={invoice.project_id?projects.get(invoice.project_id):undefined}/>)}</ListGroup></View>)}
      </>:section==='Expenses'?<>
        {!expenseRows.length&&!monthRows.length&&<EmptyState illustration={expenses.length||months.length?'search':'expense'} title={expenses.length||months.length?'No Matching Expenses':'No Expenses Yet'} description={expenses.length||months.length?'Try a different search or filter.':'Record personal, freelance and project costs in one place.'} actionVariant={expenses.length||months.length?'outline':'primary'} actionLabel={expenses.length||months.length?'Clear Filters':'Add Expense'} onAction={()=>{if(expenses.length||months.length){clear();}else router.push('/expense');}}/>}
        {!!expenseRows.length&&<ListGroup>{expenseRows.map((expense,index)=><ExpenseItem key={expense.id} first={index===0} expense={expense} details={detailsOf(expense)}/>)}</ListGroup>}
        {!!monthRows.length&&<View className="gap-2"><Text className="font-display text-foreground text-xl">Monthly Totals</Text><ListGroup>{monthRows.map((row,index)=><View key={row.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/legacy-expense',params:{id:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{row.month}</ListGroup.ItemTitle><ListGroup.ItemDescription>{accounts.get(row.bank_account_id??'')??'No Account Yet'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="text-spend font-semibold">{formatMoney(row.personal+row.business,row.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup></View>}
      </>:<>
        {!paymentRows.length&&<EmptyState illustration={payments.length?'search':'payment'} title={payments.length?'No Matching Payments':'No Payments Yet'} description={payments.length?'Try a different search or filter.':'Record a payment against an invoice to track money received.'} actionVariant={payments.length?'outline':'primary'} actionLabel={payments.length?'Clear Filters':'Record Payment'} onAction={()=>{if(payments.length){clear();}else router.push('/invoice-picker');}}/>}
        {!!paymentRows.length&&<ListGroup>{paymentRows.map((payment,index)=><PaymentItem key={payment.id} first={index===0} payment={payment} title={customersFor.get(payment.invoice_id)??payment.code}/>)}</ListGroup>}
      </>}
      <ListGroup><ListGroup.Item onPress={()=>router.push('/bills')}><ListGroup.ItemContent><ListGroup.ItemTitle>Vendor Bills</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item><Separator/><ListGroup.Item onPress={()=>router.push('/ledger')}><ListGroup.ItemContent><ListGroup.ItemTitle>Money Flow Ledger</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></ListGroup>
    </ScrollView>
  </SafeAreaView>;
}
