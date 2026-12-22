import { EmptyState } from '../../components/EmptyState';
import { useState } from 'react';
import { router } from 'expo-router';
import { Avatar, Button, Card, Chip, ListGroup, Separator, Tabs, SearchField } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { calculateInvoice, CURRENCIES, formatMoney } from '../../../../src/domain';
import { useAppData,useRefreshOnFocus } from '../../lib/app-data';

export default function MoneyScreen(){
  const {repos}=useAppData();useRefreshOnFocus();
  const [section,setSection]=useState('Invoices'),[filter,setFilter]=useState('All'),[query,setQuery]=useState('');
  const payments=repos.payments.list(),invoices=repos.invoices.list(),customers=new Map(repos.customers.list().map(c=>[c.id,c.client_name]));
  const invoiceRows=invoices.map(invoice=>({invoice,calc:calculateInvoice(invoice,payments)}));
  const customersFor=new Map(invoices.map(i=>[i.id,customers.get(i.customer_id)??'Customer']));
  const q=query.toLowerCase().trim();
  const matches=(text:string)=>text.toLowerCase().includes(q);
  const base=invoiceRows.filter(({invoice})=>matches(invoice.code+' '+(customersFor.get(invoice.id)??'')));
  const visible=base.filter(({calc})=>filter==='All'||calc.status===filter||filter==='UNPAID'&&calc.status==='RECEIVED');
  const pBase=payments.filter(p=>matches(p.code+' '+(customersFor.get(p.invoice_id)??'')));
  const paymentRows=pBase.filter(p=>filter==='All'||filter===p.status);
  const invoiceFilters=['All','UNPAID','PARTIALLY PAID','PAID'],paymentFilters=['All','Received','Pending'];
  const receivables=visible.filter(r=>r.calc.status!=='PAID'),paid=visible.filter(r=>r.calc.status==='PAID');
  return <SafeAreaView edges={['top']} style={{flex:1}}>
    <ScrollView contentContainerClassName="p-5 gap-4 pb-6" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text className="font-display text-foreground text-[34px]">Money</Text>
      <Tabs value={section} onValueChange={v=>{setSection(v);setFilter('All');}}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>{['Invoices','Payments'].map(v=><Tabs.Trigger key={v} value={v} className="flex-1"><Tabs.Label>{v}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>
      <SearchField value={query} onChange={setQuery}><SearchField.Group><SearchField.SearchIcon/><SearchField.Input placeholder={section==='Invoices'?'Search invoices':'Search payments'}/><SearchField.ClearButton/></SearchField.Group></SearchField>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">{(section==='Invoices'?invoiceFilters:paymentFilters).map(v=>{
        const count=section==='Invoices'?base.filter(({calc})=>v==='All'||calc.status===v||v==='UNPAID'&&calc.status==='RECEIVED').length:pBase.filter(p=>v==='All'||p.status===v).length;
        return <Button key={v} size="sm" variant="outline" className={v===filter?'bg-ink-500 border-ink-500':undefined} onPress={()=>setFilter(v)}><Button.Label className={v===filter?'text-snow-500':'text-ink-500'}>{v==='All'?v:v.toLowerCase().replace(/^./,c=>c.toUpperCase())} {count}</Button.Label></Button>
      })}</ScrollView>
      {section==='Invoices'?<>
        {!visible.length&&<EmptyState illustration={invoices.length?'search':'invoice'} icon="invoice" tone="lime-soft" title={invoices.length?'No matching invoices':'Your first invoice'} description={invoices.length?'Try a different search or filter.':'Bill your client and track the payment when it arrives.'} actionVariant={invoices.length?'outline':'primary'} actionLabel={invoices.length?'Clear filters':'New invoice'} onAction={()=>{if(invoices.length){setFilter('All');setQuery('');}else router.push('/invoice');}}/>}
        {receivables.length>0&&<Card className="bg-orange-200 p-5"><Card.Body className="gap-3"><Text className="font-medium text-ink-500">To collect</Text>{CURRENCIES.filter(c=>receivables.some(r=>r.calc.paid_currency===c)).map(c=><View key={c} className="gap-1"><Text className="text-xs font-normal text-ink-500">{c}</Text><Text className="font-display text-ink-500 text-[30px]" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(receivables.filter(r=>r.calc.paid_currency===c).reduce((sum,r)=>sum+r.calc.receivable,0),c)}</Text></View>)}</Card.Body></Card>}
        {[{label:'To collect',rows:receivables},{label:'Paid',rows:paid}].filter(g=>g.rows.length>0).map(group=><View key={group.label} className="gap-2">{group.label==='Paid'&&<Text className="font-display text-foreground text-xl">Paid</Text>}<ListGroup>{group.rows.map(({invoice,calc},index)=>{
          const customer=customersFor.get(invoice.id)??'Customer',initials=customer.split(/\s+/).slice(0,2).map(w=>w[0]).join('');
          const project=invoice.project_id?repos.projects.getById(invoice.project_id)?.name:null;
          return <View key={invoice.id}>{index>0&&<Separator className="ml-16 mr-3"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}>
            <ListGroup.ItemPrefix><Avatar size="sm" className={calc.status==='PAID'?'bg-lime-100':'bg-orange-100'}><Avatar.Fallback className="text-ink-500">{initials}</Avatar.Fallback></Avatar></ListGroup.ItemPrefix>
            <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{customer}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{invoice.code}{project?', '+project:''}</ListGroup.ItemDescription></ListGroup.ItemContent>
            <ListGroup.ItemSuffix><View className="items-end gap-1"><Text className="font-semibold text-foreground" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(invoice.billed_amount,invoice.currency)}</Text><Chip variant="soft" size="sm" color={calc.status==='PAID'?'success':'warning'}>{calc.status==='PAID'?'Paid':calc.status==='PARTIALLY PAID'?'Partial':calc.status==='RECEIVED'?'Received':'Unpaid'}</Chip></View></ListGroup.ItemSuffix>
          </ListGroup.Item></View>
        })}</ListGroup></View>)}
      </>:<>
        {!paymentRows.length&&<EmptyState illustration={payments.length?'search':undefined} icon="payment" tone="silver" title={payments.length?'No matching payments':'No payments yet'} description={payments.length?'Try a different search or filter.':'Record a payment against an invoice to track money received.'} actionVariant={payments.length?'outline':'primary'} actionLabel={payments.length?'Clear filters':'Record payment'} onAction={()=>{if(payments.length){setFilter('All');setQuery('');}else router.push('/invoice-picker');}}/>}
        {!!paymentRows.length&&<ListGroup>{paymentRows.map((payment,index)=><View key={payment.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:payment.invoice_id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{customersFor.get(payment.invoice_id)??payment.code}</ListGroup.ItemTitle><ListGroup.ItemDescription>{payment.code}, {payment.date_received??'Pending'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><View className="items-end gap-1"><Text className="text-foreground font-semibold">{formatMoney(payment.amount,payment.currency)}</Text><Chip variant="soft" size="sm" color={payment.status==='Received'&&!payment.voided_at&&!payment.reverses_payment_id?'success':'warning'}>{payment.voided_at?'Voided':payment.reverses_payment_id?'Reversal':payment.status}</Chip></View></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>}
      </>}
      <ListGroup><ListGroup.Item onPress={()=>router.push('/bills')}><ListGroup.ItemContent><ListGroup.ItemTitle>Vendor bills</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item><Separator/><ListGroup.Item onPress={()=>router.push('/ledger')}><ListGroup.ItemContent><ListGroup.ItemTitle>Money flow ledger</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></ListGroup>
    </ScrollView>
  </SafeAreaView>;
}
