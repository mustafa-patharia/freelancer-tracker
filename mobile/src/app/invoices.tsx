import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Button, Chip, ListGroup, Separator } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { calculateInvoice, formatMoney } from '../../../src/domain';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
export default function InvoicesScreen(){
  const {repos}=useAppData();useRefreshOnFocus();const invoices=repos.invoices.list(),payments=repos.payments.list();
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    {(invoices.length>0)&&<Button onPress={()=>router.push('/invoice')}>New invoice</Button>}
    {!invoices.length?<EmptyState illustration="invoice" title="Your first invoice" description="Bill your client and track the payment against it." icon="invoice" tone="lime-soft" actionLabel="New invoice" onAction={()=>router.push('/invoice')} />:<ListGroup>{invoices.map((invoice,index)=>{
      const calc=calculateInvoice(invoice,payments);
      return <View key={invoice.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{invoice.code} · {formatMoney(invoice.billed_amount,invoice.currency)}</ListGroup.ItemTitle><ListGroup.ItemDescription>{repos.customers.getById(invoice.customer_id)?.client_name} · {invoice.invoice_date}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Chip variant="soft" color={calc.status==='PAID'?'success':'warning'}>{calc.status}</Chip></ListGroup.ItemSuffix></ListGroup.Item></View>
    })}</ListGroup>}
  </ScrollView>
}
