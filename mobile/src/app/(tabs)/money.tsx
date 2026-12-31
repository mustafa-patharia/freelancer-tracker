import { CustomerAvatar } from '../../components/CustomerAvatar';
import { TabPage } from '../../components/TabPage';
import { ListSearch, QUICK, SearchToggle, useListSearch } from '../../components/ListSearch';
import { EmptyState } from '../../components/EmptyState';
import { Section } from '../../components/Section';
import { memo, useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Separator, Tabs } from 'heroui-native';
import { Card, ListGroup } from '../../components/surfaces';
import { RowAmount } from '../../components/RowEnd';
import { View } from 'react-native';
import { Text } from '../../components/Text';
import type { ExpenseItemRow, InvoiceRow, MoneyInRow, PaymentRow } from '../../../../src/data/types';
import { calculateInvoice, CURRENCIES, formatMoney } from '../../../../src/domain';
import { accountName } from '../../lib/accounts';
import { applyFilters, inPeriod, optionsIn, PERIODS, type FilterGroup } from '../../lib/filters';
import { counted, statusLabel } from '../../lib/form';
import { useAppData } from '../../lib/app-data';
import { useBackgroundVersion } from '../../lib/live';
import { useModules } from '../../lib/modules';
import { MONEY_IN } from '../../lib/people';
import { showDate, showDay, showMonth } from '../../lib/dates';
import { EXPENSE_TYPES, standingLine, typeOf } from '../../lib/expenses';
import { useExpenseMonth } from '../../components/ExpenseOverview';
import { expenseStandings, type ExpenseStanding } from '../../../../src/data/expenseOverview';

// The rows are memoized, so typing or filtering draws only the ones that come and go.
const InvoiceItem=memo(function InvoiceItem({invoice,calc,customer,logo,project,first}:{invoice:InvoiceRow;calc:ReturnType<typeof calculateInvoice>;customer:string;logo?:string|null;project?:string;first:boolean}){
  return <View>{!first&&<Separator className="ml-18 mr-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}>
    <ListGroup.ItemPrefix><CustomerAvatar name={customer} logo={logo} className={calc.status==='PAID'?'bg-success-soft':'bg-warning-soft'} textClassName={calc.status==='PAID'?'text-on-lime':'text-on-orange'}/></ListGroup.ItemPrefix>
    <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{customer}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{invoice.code}{project?', '+project:''}</ListGroup.ItemDescription></ListGroup.ItemContent>
    <RowAmount amount={formatMoney(invoice.billed_amount,invoice.currency)} color={calc.status==='PAID'?'success':'warning'} status={calc.status==='PAID'?'Paid':calc.status==='PARTIALLY PAID'?'Partial':calc.status==='RECEIVED'?'Received':'Unpaid'}/>
  </ListGroup.Item></View>
});

const PaymentItem=memo(function PaymentItem({payment,title,first}:{payment:PaymentRow;title:string;first:boolean}){
  return <View>{!first&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:payment.invoice_id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{title}</ListGroup.ItemTitle><ListGroup.ItemDescription>{payment.code}, {payment.date_received?showDate(payment.date_received):'Pending'}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount amount={formatMoney(payment.amount,payment.currency)} color={payment.status==='Received'&&!payment.voided_at&&!payment.reverses_payment_id?'success':'warning'} status={payment.voided_at?'Voided':payment.reverses_payment_id?'Reversal':payment.status}/></ListGroup.Item></View>;
});

const ExpenseItem=memo(function ExpenseItem({expense,details,standing,first}:{expense:ExpenseItemRow;details:string;standing?:ExpenseStanding;first:boolean}){
  const line=standing&&standingLine(standing,expense.amount,expense.currency,formatMoney);
  return <View>{!first&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/expense-detail',params:{id:expense.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{expense.description}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{details}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount amount={formatMoney(expense.amount,expense.currency)} note={line?line.text:undefined} noteTone={line?line.tone:undefined}/></ListGroup.Item></View>;
});

const SECTIONS=['Invoices','Payments','Expenses'] as const;

/** Money in and out: what clients owe, what they paid, and what was spent. `section` opens one of them, and `at` lets the same one be opened again. */
export default function MoneyScreen(){
  const {repos}=useAppData(),version=useBackgroundVersion();
  const params=useLocalSearchParams<{section?:string;at?:string}>(),[opened,setOpened]=useState('');
  const modules=useModules(),shown=SECTIONS.filter(name=>name!=='Expenses'||modules.expenses);
  const [picked,setSection]=useState<typeof SECTIONS[number]>('Invoices'),section=shown.includes(picked)?picked:'Invoices';
  const search=useListSearch(section),{values,text:q}=search;
  const wanted=SECTIONS.find(name=>name===params.section);
  if(wanted&&params.at&&params.at!==opened){setOpened(params.at);setSection(wanted);search.reset();}
  // Read again when something is saved, not on every letter typed or filter tapped.
  const {payments,invoices,customers,invoiceRows,customersFor,accounts,customerOf,projects,expenses,months,categories,people,moneyIn,standings}=useMemo(()=>{
    const payments=repos.payments.list(),invoices=repos.invoices.list(),customers=new Map(repos.customers.list().map(c=>[c.id,c]));
    return {payments,invoices,customers,version,
      invoiceRows:invoices.map(invoice=>({invoice,calc:calculateInvoice(invoice,payments)})),
      customersFor:new Map(invoices.map(i=>[i.id,customers.get(i.customer_id)?.client_name??'Customer'])),
      accounts:new Map(repos.bankAccounts.list().map(account=>[account.id,accountName(account)])),
      customerOf:new Map(invoices.map(i=>[i.id,i.customer_id])),
      projects:new Map(repos.projects.list().map(p=>[p.id,p.name])),
      expenses:repos.expenseItems.list(),months:repos.expenses.list(),categories:new Map(repos.expenseCategories.list().map(c=>[c.id,c.name])),
      people:new Map(repos.people.list().map(p=>[p.id,p.name])),moneyIn:repos.moneyIn.list(),standings:expenseStandings(repos)};
  },[repos,version]);
  const choices=(names:readonly string[])=>names.map(value=>({value,label:statusLabel(value)}));
  const matches=(text:string)=>text.toLowerCase().includes(q);
  const invoiceGroups:FilterGroup<typeof invoiceRows[number]>[]=[
    {key:QUICK,label:'Status',options:choices(['UNPAID','PARTIALLY PAID','PAID']),test:({calc},value)=>calc.status===value||value==='UNPAID'&&calc.status==='RECEIVED'},
    {key:'customer',label:'Customer',options:optionsIn(invoices.map(i=>i.customer_id),id=>customers.get(id)?.client_name??'Customer'),test:({invoice},value)=>invoice.customer_id===value},
    {key:'date',label:'Invoice Date',options:PERIODS,test:({invoice},value)=>inPeriod(invoice.invoice_date,value)},
    {key:'kind',label:'Billed For',options:[{value:'project',label:'Project'},{value:'service',label:'Service'}],test:({invoice},value)=>value==='project'?!!invoice.project_id:invoice.service_ids.length>0},
    {key:'currency',label:'Currency',options:optionsIn(invoices.map(i=>i.currency)),test:({invoice},value)=>invoice.currency===value},
  ];
  const paymentGroups:FilterGroup<typeof payments[number]>[]=[
    {key:QUICK,label:'Status',options:choices(['Received','Pending']),test:(p,value)=>p.status===value},
    {key:'customer',label:'Customer',options:optionsIn(payments.map(p=>customerOf.get(p.invoice_id)),id=>customers.get(id)?.client_name??'Customer'),test:(p,value)=>customerOf.get(p.invoice_id)===value},
    {key:'account',label:'Payment Method',options:optionsIn(payments.map(p=>p.bank_account_id),id=>accounts.get(id)??'Account'),test:(p,value)=>p.bank_account_id===value},
    {key:'date',label:'Date Received',options:PERIODS,test:(p,value)=>inPeriod(p.date_received,value)},
    {key:'currency',label:'Currency',options:optionsIn(payments.map(p=>p.currency)),test:(p,value)=>p.currency===value},
  ];
  const expenseGroups:FilterGroup<typeof expenses[number]>[]=[
    {key:QUICK,label:'Type',options:choices(EXPENSE_TYPES),test:(e,value)=>typeOf(e)===value},
    {key:'category',label:'Category',options:optionsIn(expenses.map(e=>e.category_id),id=>categories.get(id)??'Category'),test:(e,value)=>e.category_id===value},
    {key:'account',label:'Payment Source',options:optionsIn(expenses.map(e=>e.bank_account_id),id=>accounts.get(id)??'Account'),test:(e,value)=>e.bank_account_id===value},
    {key:'project',label:'Project',options:optionsIn(expenses.map(e=>e.project_id),id=>projects.get(id)??'Project'),test:(e,value)=>e.project_id===value},
    {key:'date',label:'Date',options:PERIODS,test:(e,value)=>inPeriod(e.expense_date,value)},
    {key:'currency',label:'Currency',options:optionsIn(expenses.map(e=>e.currency)),test:(e,value)=>e.currency===value},
  ];
  const hasRecords={Invoices:invoices.length>0,Payments:payments.length>0||moneyIn.length>0,Expenses:expenses.length>0||months.length>0}[section];
  const searching=search.open&&hasRecords,overview=section==='Expenses'&&hasRecords&&!searching;
  const visible=applyFilters(invoiceRows.filter(({invoice})=>matches(invoice.code+' '+(customersFor.get(invoice.id)??''))),invoiceGroups,section==='Invoices'?values:{});
  const paymentRows=applyFilters(payments.filter(p=>matches(p.code+' '+(customersFor.get(p.invoice_id)??''))),paymentGroups,section==='Payments'?values:{});
  // One line in the list: whose or what it is for, then the day. Search still finds the account, category and payer.
  const aboutOf=(e:ExpenseItemRow)=>`${people.get(e.for_person_id??e.paid_by_person_id??'')??projects.get(e.project_id??'')??categories.get(e.category_id??'')??typeOf(e)}, ${showDay(e.expense_date)}`;
  const detailsOf=(e:ExpenseItemRow)=>[aboutOf(e),categories.get(e.category_id??''),accounts.get(e.bank_account_id??'')].join(' ');
  const expenseRows=applyFilters(expenses.filter(e=>matches(e.description+' '+detailsOf(e))),expenseGroups,section==='Expenses'?values:{});
  const month=useExpenseMonth({version,active:overview,types:values[QUICK]??[],renderExpense:(expense,first)=><ExpenseItem first={first} expense={expense} details={aboutOf(expense)} standing={standings.get(expense.id)}/>});
  // Old monthly totals have no day, type or category, so they show only while nothing narrows the list.
  const monthRows=!search.filtered&&!q?months:[];
  const countOf=<T,>(rows:readonly T[],groups:readonly FilterGroup<T>[])=>(value?:string)=>value?applyFilters(rows,groups,{[QUICK]:[value]}).length:rows.length;
  const lists={
    Invoices:{groups:invoiceGroups,result:counted(visible.length,'Invoice'),count:countOf(invoiceRows,invoiceGroups)},
    Payments:{groups:paymentGroups,result:counted(paymentRows.length,'Payment'),count:countOf(payments,paymentGroups)},
    Expenses:{groups:expenseGroups,result:counted(expenseRows.length,'Expense'),count:month.count},
  };
  const moneyInDetails=(m:MoneyInRow)=>[showDate(m.received_date),MONEY_IN[m.kind],m.person_id&&people.get(m.person_id),accounts.get(m.bank_account_id)].filter(Boolean).join(', ');
  // Refunds, repayments and interest have no invoice, so they have their own list, shown while no payment filter is on.
  const moneyInRows=!search.filtered?moneyIn.filter(m=>matches(m.description+' '+moneyInDetails(m))):[];
  const receivables=visible.filter(r=>r.calc.status!=='PAID'),paid=visible.filter(r=>r.calc.status==='PAID');
  const toCollect=CURRENCIES.map(currency=>({currency,rows:receivables.filter(r=>r.calc.paid_currency===currency)})).filter(({rows})=>rows.length>0).map(({currency,rows})=>({currency,amount:rows.reduce((sum,r)=>sum+r.calc.receivable,0)}));
  // A search looks for records, so it shows only those and no totals.
  const totals=searching?null:{
    Invoices:toCollect.length>0&&<Card className="bg-tint-orange p-4"><Card.Body className="gap-2"><Text className="font-medium text-on-orange">To Collect</Text><View className="flex-row flex-wrap gap-x-4 gap-y-2">{toCollect.map(({currency,amount})=><View key={currency} className="grow basis-[40%]"><Text className="text-xs font-normal text-on-orange">{currency}</Text><Text className={'font-display text-on-orange '+(toCollect.length>1?'text-2xl':'text-3xl')} adjustsFontSizeToFit numberOfLines={1}>{formatMoney(amount,currency)}</Text></View>)}</View></Card.Body></Card>,
    Payments:null,
    Expenses:overview&&month.totals,
  }[section];
  return <TabPage title="Money" list={search.key}
    actions={hasRecords ? <SearchToggle search={search} label={section}/> : undefined}
    top={<>
      <Tabs value={section} onValueChange={v=>setSection(v as typeof section)}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>{shown.map(v=><Tabs.Trigger key={v} value={v} className="flex-1 h-11"><Tabs.Label>{v}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>
      {hasRecords&&<ListSearch search={search} label={section} {...lists[section]}/>}
    </>}>
      {totals}
      {section==='Invoices'?<>
        {!visible.length&&<EmptyState illustration={invoices.length?'search':'invoice'} title={invoices.length?'No Matching Invoices':'No Invoices'} description={invoices.length?'Try a different search or filter.':'Bill your client and track the payment when it arrives.'} actionVariant={invoices.length?'outline':'primary'} actionLabel={invoices.length?'Clear Filters':'New Invoice'} onAction={()=>{if(invoices.length){search.clear();}else router.push('/invoice');}}/>}
        {[{label:'To Collect',rows:receivables},{label:'Paid',rows:paid}].filter(g=>g.rows.length>0).map(group=><Section key={group.label} title={group.label==='Paid'?'Paid':undefined}><ListGroup>{group.rows.map(({invoice,calc},index)=><InvoiceItem key={invoice.id} first={index===0} invoice={invoice} calc={calc} customer={customersFor.get(invoice.id)??'Customer'} logo={customers.get(invoice.customer_id)?.logo_uri} project={invoice.project_id?projects.get(invoice.project_id):undefined}/>)}</ListGroup></Section>)}
      </>:section==='Expenses'?overview?month.list:<>
        {!expenseRows.length&&!monthRows.length&&<EmptyState illustration={expenses.length||months.length?'search':'expense'} title={expenses.length||months.length?'No Matching Expenses':'No Expenses'} description={expenses.length||months.length?'Try a different search or filter.':'Project, business and personal costs in one place.'} actionVariant={expenses.length||months.length?'outline':'primary'} actionLabel={expenses.length||months.length?'Clear Filters':'New Expense'} onAction={()=>{if(expenses.length||months.length){search.clear();}else router.push('/expense');}}/>}
        {!!expenseRows.length&&<ListGroup>{expenseRows.map((expense,index)=><ExpenseItem key={expense.id} first={index===0} expense={expense} details={aboutOf(expense)} standing={standings.get(expense.id)}/>)}</ListGroup>}
        {!!monthRows.length&&<Section title="Monthly Totals"><ListGroup>{monthRows.map((row,index)=><View key={row.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/legacy-expense',params:{id:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{showMonth(row.month)}</ListGroup.ItemTitle><ListGroup.ItemDescription>{accounts.get(row.bank_account_id??'')??'No Account'}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount tone="text-spend" amount={formatMoney(row.personal+row.business,row.currency)}/></ListGroup.Item></View>)}</ListGroup></Section>}
      </>:<>
        {!paymentRows.length&&!moneyInRows.length&&<EmptyState illustration={payments.length?'search':'payment'} title={payments.length?'No Matching Payments':'No Payments'} description={payments.length?'Try a different search or filter.':'Record a payment against an invoice to track money received.'} actionVariant={payments.length?'outline':'primary'} actionLabel={payments.length?'Clear Filters':'Record Payment'} onAction={()=>{if(payments.length){search.clear();}else router.push('/invoice-picker');}}/>}
        {!!paymentRows.length&&<ListGroup>{paymentRows.map((payment,index)=><PaymentItem key={payment.id} first={index===0} payment={payment} title={customersFor.get(payment.invoice_id)??payment.code}/>)}</ListGroup>}
        {!!moneyInRows.length&&<Section title="Other Credits"><ListGroup>{moneyInRows.map((row,index)=><View key={row.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/money-in',params:{id:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{row.description}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={2}>{moneyInDetails(row)}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount tone="text-gain" amount={formatMoney(row.amount,row.currency)}/></ListGroup.Item></View>)}</ListGroup></Section>}
      </>}
      {!searching&&<ListGroup>{modules.bills&&<><ListGroup.Item onPress={()=>router.push('/bills')}><ListGroup.ItemContent><ListGroup.ItemTitle>Vendor Bills</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item><Separator className="mx-4"/></>}<ListGroup.Item onPress={()=>router.push('/ledger')}><ListGroup.ItemContent><ListGroup.ItemTitle>Money Flow Ledger</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></ListGroup>}
  </TabPage>;
}
