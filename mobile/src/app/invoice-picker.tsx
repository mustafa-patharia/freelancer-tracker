import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { calculateInvoice, canTakePayment } from '../../../src/domain';
import { useAppData,useRefreshOnFocus } from '../lib/app-data';
import { useMoney } from '../lib/privacy';
export default function InvoicePicker(){
  const formatMoney = useMoney();
  const {repos}=useAppData();useRefreshOnFocus();const payments=repos.payments.list();
  const rows=repos.invoices.list().filter(row=>canTakePayment(row,payments));
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">{rows.length?<ListGroup>{rows.map((row,index)=>{
    // A payment already noted as pending is chosen on the invoice, so the same money is not entered twice.
    const pending=payments.some(p=>p.invoice_id===row.id&&p.status==='Pending');
    const calc=calculateInvoice(row,payments);
    return <View key={row.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>pending?router.replace({pathname:'/invoice-detail',params:{id:row.id}}):router.replace({pathname:'/payment',params:{invoiceId:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{row.code}</ListGroup.ItemTitle><ListGroup.ItemDescription>{repos.customers.getById(row.customer_id)?.client_name}{calc.applied>0?', partially paid':''}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-semibold text-foreground">{formatMoney(calc.receivable,calc.paid_currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>
  })}</ListGroup>:<EmptyState illustration="invoice" title="No Unpaid Invoices" description="Create an invoice before recording a receipt." actionLabel="Create an Invoice" onAction={()=>router.replace('/invoice')} />}</ScrollView>;
}
