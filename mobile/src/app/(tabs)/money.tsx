import { InvoiceRecordCard, PaymentRecordCard } from '../../components/MoneyRecordCards';
import { WorkspaceTabs } from '../../components/SelectionPills';
import { useVendorBillList } from '../../components/VendorBillList';
import { bankPatterns } from '../../lib/patterns';
import { TabPage } from '../../components/TabPage';
import { ListSearch, QUICK, SearchToggle, useListSearch } from '../../components/ListSearch';
import { EmptyState } from '../../components/EmptyState';
import { Section } from '../../components/Section';
import { memo, useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Separator } from 'heroui-native';
import { Card, ListGroup } from '../../components/surfaces';
import { RowAmount } from '../../components/RowEnd';
import { View } from 'react-native';
import { Text } from '../../components/Text';
import type { ExpenseItemRow, MoneyInRow } from '../../../../src/data/types';
import { calculateInvoice, CURRENCIES, formatMoney, invoiceItems, invoiceProjectIds } from '../../../../src/domain';
import { accountName } from '../../lib/accounts';
import { applyFilters, inPeriod, optionsIn, PERIODS, type FilterGroup } from '../../lib/filters';
import { counted, statusLabel } from '../../lib/form';
import { useAppData } from '../../lib/app-data';
import { useBackgroundVersion } from '../../lib/live';
import { MONEY_SECTIONS, useModules } from '../../lib/modules';
import { MONEY_IN } from '../../lib/people';
import { showDate, showDay, showMonth } from '../../lib/dates';
import { EXPENSE_TYPES, standingLine, typeOf } from '../../lib/expenses';
import { useExpenseMonth } from '../../components/ExpenseOverview';
import { expenseStandings, type ExpenseStanding } from '../../../../src/data/expenseOverview';

// The rows are memoized, so typing or filtering draws only the ones that come and go.
const ExpenseItem=memo(function ExpenseItem({expense,details,standing,first}:{expense:ExpenseItemRow;details:string;standing?:ExpenseStanding;first:boolean}){
  const line=standing&&standingLine(standing,expense.amount,expense.currency,formatMoney);
  return <View>{!first&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/expense-detail',params:{id:expense.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{expense.description}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{details}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount amount={formatMoney(expense.amount,expense.currency)} note={line?line.text:undefined} noteTone={line?line.tone:undefined}/></ListGroup.Item></View>;
});

type MoneySection = typeof MONEY_SECTIONS[number]['name'];

/** Money in and out: what clients owe, what they paid, and what was spent. `section` opens one of them, and `at` lets the same one be opened again. */
export default function MoneyScreen(){
  const {repos}=useAppData(),version=useBackgroundVersion();
  const params=useLocalSearchParams<{section?:string;at?:string}>(),[opened,setOpened]=useState('');
  const modules=useModules(),shown=MONEY_SECTIONS.filter(item=>!('module' in item)||modules[item.module]).map(({name})=>name);
  const wanted=shown.find(name=>name===params.section);
  const [picked,setSection]=useState<MoneySection>(wanted??'Invoices'),section=shown.includes(picked)?picked:'Invoices';
  const search=useListSearch(section),{values,text:q}=search;
  if(wanted&&params.at&&params.at!==opened){setOpened(params.at);setSection(wanted);search.reset();}
  const vendorBills=useVendorBillList(section==='Vendor Bills',version,search);
  // Read again when something is saved, not on every letter typed or filter tapped.
  const {payments,invoices,customers,invoiceRows,customersFor,accounts,customerOf,invoiceCodes,projects,expenses,months,categories,people,moneyIn,standings}=useMemo(()=>{
    const payments=repos.payments.list(),invoices=repos.invoices.list(),customers=new Map(repos.customers.list().map(c=>[c.id,c]));
    return {payments,invoices,customers,version,
      invoiceRows:invoices.map(invoice=>({invoice,calc:calculateInvoice(invoice,payments)})),
      customersFor:new Map(invoices.map(i=>[i.id,customers.get(i.customer_id)?.client_name??'Customer'])),
      accounts:new Map(repos.bankAccounts.list().map(account=>[account.id,accountName(account)])),
      customerOf:new Map(invoices.map(i=>[i.id,i.customer_id])),
      invoiceCodes:new Map(invoices.map(i=>[i.id,i.code])),
      projects:new Map(repos.projects.list().map(p=>[p.id,p.name])),
      expenses:repos.expenseItems.list(),months:repos.expenses.list(),categories:new Map(repos.expenseCategories.list().map(c=>[c.id,c.name])),
      people:new Map(repos.people.list().map(p=>[p.id,p.name])),moneyIn:repos.moneyIn.list(),standings:expenseStandings(repos)};
  },[repos,version]);
  const choices=(names:readonly string[])=>names.map(value=>({value,label:statusLabel(value)}));
  const matches=(text:string)=>text.toLowerCase().includes(q);
  const invoiceGroups:FilterGroup<typeof invoiceRows[number]>[]=[
    {key:QUICK,label:'Invoice Date',options:PERIODS,test:({invoice},value)=>inPeriod(invoice.invoice_date,value)},
    {key:'customer',label:'Customer',options:optionsIn(invoices.map(i=>i.customer_id),id=>customers.get(id)?.client_name??'Customer'),test:({invoice},value)=>invoice.customer_id===value},
    {key:'kind',label:'Billed For',options:[{value:'project',label:'Project'},{value:'service',label:'Service'},{value:'items',label:'Goods or Other Charges'},{value:'order',label:'Sales Order'}],
      test:({invoice},value)=>value==='project'?invoiceProjectIds(invoice).length>0:value==='service'?invoice.service_ids.length>0:value==='items'?invoiceItems(invoice).some(item=>!item.project_id&&!item.service_id):!!invoice.sales_order_id},
    {key:'currency',label:'Currency',options:optionsIn(invoices.map(i=>i.currency)),test:({invoice},value)=>invoice.currency===value},
  ];
  const paymentGroups:FilterGroup<typeof payments[number]>[]=[
    {key:QUICK,label:'Date Received',options:PERIODS,test:(p,value)=>inPeriod(p.date_received,value)},
    {key:'statusFilter',label:'Status',options:choices(['Received','Pending','Voided','Reversal']),test:(p,value)=>(p.voided_at?'Voided':p.reverses_payment_id?'Reversal':p.status)===value},
    {key:'customer',label:'Customer',options:optionsIn(payments.map(p=>customerOf.get(p.invoice_id)),id=>customers.get(id)?.client_name??'Customer'),test:(p,value)=>customerOf.get(p.invoice_id)===value},
    {key:'account',label:'Payment Method',options:optionsIn(payments.map(p=>p.bank_account_id),id=>accounts.get(id)??'Account'),test:(p,value)=>p.bank_account_id===value},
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
  const hasRecords={Invoices:invoices.length>0,Payments:payments.length>0||moneyIn.length>0,Expenses:expenses.length>0||months.length>0,'Vendor Bills':vendorBills.hasRecords}[section];
  const searching=search.open&&hasRecords,overview=section==='Expenses'&&hasRecords&&!searching;
  const visible=applyFilters(invoiceRows.filter(({invoice})=>matches(invoice.code+' '+(customersFor.get(invoice.id)??''))),invoiceGroups,section==='Invoices'?values:{});
  const paymentRows=applyFilters(payments.filter(p=>matches([p.code,invoiceCodes.get(p.invoice_id),customersFor.get(p.invoice_id),accounts.get(p.bank_account_id)].join(' '))),paymentGroups,section==='Payments'?values:{});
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
    'Vendor Bills':vendorBills,
  };
  const moneyInDetails=(m:MoneyInRow)=>[showDate(m.received_date),MONEY_IN[m.kind],m.person_id&&people.get(m.person_id),accounts.get(m.bank_account_id)].filter(Boolean).join(', ');
  // Refunds, repayments and interest have no invoice, so they have their own list, shown while no payment filter is on.
  const moneyInRows=!search.filtered?moneyIn.filter(m=>matches(m.description+' '+moneyInDetails(m))):[];
  const receivables = visible.filter(row => row.calc.status !== 'PAID');
  const invoiceSections = [
    { label: 'Awaiting Payment', rows: receivables.filter(row => row.calc.status === 'UNPAID' || row.calc.status === 'RECEIVED') },
    { label: 'Partially Paid', rows: receivables.filter(row => row.calc.status === 'PARTIALLY PAID') },
    { label: 'Paid', rows: visible.filter(row => row.calc.status === 'PAID') },
  ];
  const toCollect = CURRENCIES.flatMap(currency => {
    const rows = receivables.filter(row => row.calc.paid_currency === currency);
    return rows.length ? [{ currency, count: rows.length, amount: rows.reduce((sum, row) => sum + row.calc.receivable, 0) }] : [];
  });
  const received = CURRENCIES.flatMap(currency => {
    const rows = paymentRows.filter(row => row.currency === currency && row.status === 'Received' && !row.voided_at && !row.reverses_payment_id);
    return rows.length ? [{ currency, count: rows.length, amount: rows.reduce((sum, row) => sum + row.amount, 0) }] : [];
  });
  const rollup = (title: string, totals: typeof toCollect, unit: string) => totals.length > 0 && <Card className="bg-ink-500" art={bankPatterns[0]}>
    <Card.Body className="gap-2">
      <Text className="font-medium text-snow-500">{title}</Text>
      <View className="flex-row flex-wrap gap-4">{totals.map(({ currency, amount, count }) => <View key={currency} className="grow basis-[40%]">
        <Text className="font-display text-snow-500 text-2xl" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(amount, currency)}</Text>
        <Text className="font-normal text-silver-300 text-sm">{counted(count, unit)}</Text>
      </View>)}</View>
    </Card.Body>
  </Card>;
  // A search looks for records, so it shows only those and no totals.
  const totals=searching?null:{
    Invoices: rollup('To Collect', toCollect, 'invoice'),
    Payments: rollup('Payments Received', received, 'payment'),
    Expenses:overview&&month.totals,
    'Vendor Bills':null,
  }[section];
  return <TabPage title="Money" list={search.key}
    actions={hasRecords ? <SearchToggle search={search} label={section}/> : undefined}
    top={<>
      <WorkspaceTabs label="Money lists" sections={shown} value={section} onChange={setSection}/>
      {hasRecords&&<ListSearch search={search} label={section} {...lists[section]}/>}
    </>}>
      {totals}
      {section==='Vendor Bills'?vendorBills.content:section==='Invoices'?<>
        {!visible.length&&<EmptyState illustration={invoices.length?'search':'invoice'} title={invoices.length?'No Matching Invoices':'No Invoices'} description={invoices.length?'Try a different search or filter.':'Bill customers for products, services, or time and track what’s due.'} actionVariant={invoices.length?'outline':'primary'} actionLabel={invoices.length?'Clear Filters':'New Invoice'} onAction={()=>{if(invoices.length){search.clear();}else router.push('/invoice');}}/>}
        {invoiceSections.filter(group => group.rows.length > 0).map(group => <Section key={group.label} title={group.label}>
          {group.rows.map(({ invoice, calc }) => <InvoiceRecordCard key={invoice.id} invoice={invoice} calc={calc}
            customer={customersFor.get(invoice.id) ?? 'Customer'}
            context={invoiceProjectIds(invoice).map(id => projects.get(id)).filter(Boolean).join(', ') || undefined}/>)}
        </Section>)}
      </>:section==='Expenses'?overview?month.list:<>
        {!expenseRows.length&&!monthRows.length&&<EmptyState illustration={expenses.length||months.length?'search':'expense'} title={expenses.length||months.length?'No Matching Expenses':'No Expenses'} description={expenses.length||months.length?'Try a different search or filter.':'Project, business and personal costs in one place.'} actionVariant={expenses.length||months.length?'outline':'primary'} actionLabel={expenses.length||months.length?'Clear Filters':'New Expense'} onAction={()=>{if(expenses.length||months.length){search.clear();}else router.push('/expense');}}/>}
        {!!expenseRows.length&&<ListGroup>{expenseRows.map((expense,index)=><ExpenseItem key={expense.id} first={index===0} expense={expense} details={aboutOf(expense)} standing={standings.get(expense.id)}/>)}</ListGroup>}
        {!!monthRows.length&&<Section title="Monthly Totals"><ListGroup>{monthRows.map((row,index)=><View key={row.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/legacy-expense',params:{id:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{showMonth(row.month)}</ListGroup.ItemTitle><ListGroup.ItemDescription>{accounts.get(row.bank_account_id??'')??'No Account'}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount tone="text-spend" amount={formatMoney(row.personal+row.business,row.currency)}/></ListGroup.Item></View>)}</ListGroup></Section>}
      </>:<>
        {!paymentRows.length&&!moneyInRows.length&&<EmptyState illustration={payments.length?'search':'payment'} title={payments.length?'No Matching Payments':'No Payments'} description={payments.length?'Try a different search or filter.':'Record a payment against an invoice to track money received.'} actionVariant={payments.length?'outline':'primary'} actionLabel={payments.length?'Clear Filters':'Record Payment'} onAction={()=>{if(payments.length){search.clear();}else router.push('/invoice-picker');}}/>}
        {paymentRows.map(payment => <PaymentRecordCard key={payment.id} payment={payment}
          title={customersFor.get(payment.invoice_id) ?? 'Customer'} account={accounts.get(payment.bank_account_id) ?? 'Account'}
          invoiceCode={invoiceCodes.get(payment.invoice_id)}/>)}
        {!!moneyInRows.length&&<Section title="Other Credits"><ListGroup>{moneyInRows.map((row,index)=><View key={row.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/money-in',params:{id:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{row.description}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={2}>{moneyInDetails(row)}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount tone="text-gain" amount={formatMoney(row.amount,row.currency)}/></ListGroup.Item></View>)}</ListGroup></Section>}
      </>}
      {!searching&&<ListGroup><ListGroup.Item onPress={()=>router.push('/ledger')}><ListGroup.ItemContent><ListGroup.ItemTitle>Money Flow Ledger</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></ListGroup>}
  </TabPage>;
}
