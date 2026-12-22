import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { ListGroup, Separator } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { calculateInvoice, formatMoney } from '../../../src/domain';
import { useAppData,useRefreshOnFocus } from '../lib/app-data';
export default function InvoicePicker(){
  const {repos}=useAppData();useRefreshOnFocus();const payments=repos.payments.list();
  const rows=repos.invoices.list().filter(row=>calculateInvoice(row,payments).status!=='PAID');
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">{rows.length?<ListGroup>{rows.map((row,index)=>{
    const payment=payments.find(p=>p.invoice_id===row.id&&!p.voided_at&&!p.reverses_payment_id);
    return <View key={row.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>payment?.status==='Received'?router.replace({pathname:'/invoice-detail',params:{id:row.id}}):router.replace({pathname:'/payment',params:{invoiceId:row.id,...(payment?{id:payment.id}:{})}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{row.code}</ListGroup.ItemTitle><ListGroup.ItemDescription>{repos.customers.getById(row.customer_id)?.client_name}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-semibold text-foreground">{formatMoney(row.billed_amount,row.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>
  })}</ListGroup>:<EmptyState illustration="invoice" title="No unpaid invoices" description="Create an invoice before recording a receipt." icon="invoice" tone="lime-soft" actionLabel="Create an invoice" onAction={()=>router.replace('/invoice')} />}</ScrollView>;
}
