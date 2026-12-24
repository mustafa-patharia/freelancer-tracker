import { AmountsToggle } from '../../components/AmountsToggle';
import { useTabBarSpace } from '../../components/TabBarFade';
import { SearchFilter } from '../../components/SearchFilter';
import { EmptyState } from '../../components/EmptyState';
import { useState } from 'react';
import { router } from 'expo-router';
import { Avatar, Button, Chip, Separator, Tabs } from 'heroui-native';
import { Card, ListGroup } from '../../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { calculateInvoice, CURRENCIES } from '../../../../src/domain';
import { accountName } from '../../lib/accounts';
import { applyFilters, inPeriod, optionsIn, PERIODS, type FilterGroup, type FilterValues } from '../../lib/filters';
import { counted, statusLabel } from '../../lib/form';
import { useAppData,useRefreshOnFocus } from '../../lib/app-data';
import { useMoney } from '../../lib/privacy';

export default function MoneyScreen(){
  const formatMoney = useMoney();
  const tabBarSpace=useTabBarSpace();
  const {repos}=useAppData();useRefreshOnFocus();
  const [section,setSection]=useState('Invoices'),[filter,setFilter]=useState('All'),[query,setQuery]=useState('');
  const [chosen,setChosen]=useState<Record<string,FilterValues>>({});
  const payments=repos.payments.list(),invoices=repos.invoices.list(),customers=new Map(repos.customers.list().map(c=>[c.id,c.client_name]));
  const invoiceRows=invoices.map(invoice=>({invoice,calc:calculateInvoice(invoice,payments)}));
  const customersFor=new Map(invoices.map(i=>[i.id,customers.get(i.customer_id)??'Customer']));
  const q=query.toLowerCase().trim();
  const matches=(text:string)=>text.toLowerCase().includes(q);
  const accounts=new Map(repos.bankAccounts.list().map(account=>[account.id,accountName(account)]));
  const customerOf=new Map(invoices.map(i=>[i.id,i.customer_id]));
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
  const values=chosen[section]??{};
  const setValues=(next:FilterValues)=>setChosen(all=>({...all,[section]:next}));
  const clear=()=>{setFilter('All');setValues({});setQuery('');};
  const base=applyFilters(invoiceRows.filter(({invoice})=>matches(invoice.code+' '+(customersFor.get(invoice.id)??''))),invoiceGroups,section==='Invoices'?values:{});
  const visible=base.filter(({calc})=>filter==='All'||calc.status===filter||filter==='UNPAID'&&calc.status==='RECEIVED');
  const pBase=applyFilters(payments.filter(p=>matches(p.code+' '+(customersFor.get(p.invoice_id)??''))),paymentGroups,section==='Payments'?values:{});
  const paymentRows=pBase.filter(p=>filter==='All'||filter===p.status);
  const invoiceFilters=['All','UNPAID','PARTIALLY PAID','PAID'],paymentFilters=['All','Received','Pending'];
  const receivables=visible.filter(r=>r.calc.status!=='PAID'),paid=visible.filter(r=>r.calc.status==='PAID');
  return <SafeAreaView edges={['top']} style={{flex:1}}>
    <ScrollView contentContainerClassName="px-5 pt-5 gap-4" contentContainerStyle={{paddingBottom:tabBarSpace}} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View className="flex-row justify-between items-end"><Text accessibilityRole="header" className="font-display text-foreground text-[34px]">Money</Text><AmountsToggle className="bg-tint-neutral"/></View>
      <Tabs value={section} onValueChange={v=>{setSection(v);setFilter('All');}}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>{['Invoices','Payments'].map(v=><Tabs.Trigger key={v} value={v} className="flex-1 h-11"><Tabs.Label>{v}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>
      {section==='Invoices'
        ?<SearchFilter query={query} onQuery={setQuery} placeholder="Search Invoices" groups={invoiceGroups} values={values} onValues={setValues} result={counted(visible.length,'Invoice')}/>
        :<SearchFilter query={query} onQuery={setQuery} placeholder="Search Payments" groups={paymentGroups} values={values} onValues={setValues} result={counted(paymentRows.length,'Payment')}/>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">{(section==='Invoices'?invoiceFilters:paymentFilters).map(v=>{
        const count=section==='Invoices'?base.filter(({calc})=>v==='All'||calc.status===v||v==='UNPAID'&&calc.status==='RECEIVED').length:pBase.filter(p=>v==='All'||p.status===v).length;
        return <Button key={v} size="sm" variant="outline" accessibilityState={{selected:v===filter}} className={v===filter?'bg-accent border-accent':undefined} onPress={()=>setFilter(v)}><Button.Label className={v===filter?'text-accent-foreground':'text-foreground'}>{statusLabel(v)} {count}</Button.Label></Button>
      })}</ScrollView>
      {section==='Invoices'?<>
        {!visible.length&&<EmptyState illustration={invoices.length?'search':'invoice'} title={invoices.length?'No Matching Invoices':'Your First Invoice'} description={invoices.length?'Try a different search or filter.':'Bill your client and track the payment when it arrives.'} actionVariant={invoices.length?'outline':'primary'} actionLabel={invoices.length?'Clear Filters':'New Invoice'} onAction={()=>{if(invoices.length){clear();}else router.push('/invoice');}}/>}
        {receivables.length>0&&<Card className="bg-tint-orange p-5"><Card.Body className="gap-3"><Text className="font-medium text-on-orange">To Collect</Text>{CURRENCIES.filter(c=>receivables.some(r=>r.calc.paid_currency===c)).map(c=><View key={c} className="gap-1"><Text className="text-xs font-normal text-on-orange">{c}</Text><Text className="font-display text-on-orange text-[30px]" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(receivables.filter(r=>r.calc.paid_currency===c).reduce((sum,r)=>sum+r.calc.receivable,0),c)}</Text></View>)}</Card.Body></Card>}
        {[{label:'To Collect',rows:receivables},{label:'Paid',rows:paid}].filter(g=>g.rows.length>0).map(group=><View key={group.label} className="gap-2">{group.label==='Paid'&&<Text className="font-display text-foreground text-xl">Paid</Text>}<ListGroup>{group.rows.map(({invoice,calc},index)=>{
          const customer=customersFor.get(invoice.id)??'Customer',initials=customer.split(/\s+/).slice(0,2).map(w=>w[0]).join('');
          const project=invoice.project_id?repos.projects.getById(invoice.project_id)?.name:null;
          return <View key={invoice.id}>{index>0&&<Separator className="ml-16 mr-3"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}>
            <ListGroup.ItemPrefix><Avatar size="sm" className={calc.status==='PAID'?'bg-success-soft':'bg-warning-soft'}><Avatar.Fallback className={calc.status==='PAID'?'text-on-lime':'text-on-orange'}>{initials}</Avatar.Fallback></Avatar></ListGroup.ItemPrefix>
            <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{customer}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{invoice.code}{project?', '+project:''}</ListGroup.ItemDescription></ListGroup.ItemContent>
            <ListGroup.ItemSuffix><View className="items-end gap-1"><Text className="font-semibold text-foreground" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(invoice.billed_amount,invoice.currency)}</Text><Chip variant="soft" size="sm" color={calc.status==='PAID'?'success':'warning'}>{calc.status==='PAID'?'Paid':calc.status==='PARTIALLY PAID'?'Partial':calc.status==='RECEIVED'?'Received':'Unpaid'}</Chip></View></ListGroup.ItemSuffix>
          </ListGroup.Item></View>
        })}</ListGroup></View>)}
      </>:<>
        {!paymentRows.length&&<EmptyState illustration={payments.length?'search':'payment'} title={payments.length?'No Matching Payments':'No Payments Yet'} description={payments.length?'Try a different search or filter.':'Record a payment against an invoice to track money received.'} actionVariant={payments.length?'outline':'primary'} actionLabel={payments.length?'Clear Filters':'Record Payment'} onAction={()=>{if(payments.length){clear();}else router.push('/invoice-picker');}}/>}
        {!!paymentRows.length&&<ListGroup>{paymentRows.map((payment,index)=><View key={payment.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:payment.invoice_id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{customersFor.get(payment.invoice_id)??payment.code}</ListGroup.ItemTitle><ListGroup.ItemDescription>{payment.code}, {payment.date_received??'Pending'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><View className="items-end gap-1"><Text className="text-foreground font-semibold">{formatMoney(payment.amount,payment.currency)}</Text><Chip variant="soft" size="sm" color={payment.status==='Received'&&!payment.voided_at&&!payment.reverses_payment_id?'success':'warning'}>{payment.voided_at?'Voided':payment.reverses_payment_id?'Reversal':payment.status}</Chip></View></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>}
      </>}
      <ListGroup><ListGroup.Item onPress={()=>router.push('/bills')}><ListGroup.ItemContent><ListGroup.ItemTitle>Vendor Bills</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item><Separator/><ListGroup.Item onPress={()=>router.push('/ledger')}><ListGroup.ItemContent><ListGroup.ItemTitle>Money Flow Ledger</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></ListGroup>
    </ScrollView>
  </SafeAreaView>;
}
