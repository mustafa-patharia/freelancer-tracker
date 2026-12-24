import { EmptyState } from '../components/EmptyState';
import { ListScreen } from '../components/ListScreen';
import { router } from 'expo-router';
import { Chip, Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { View } from 'react-native';
import { calculateInvoice } from '../../../src/domain';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { useMoney } from '../lib/privacy';
export default function InvoicesScreen(){
  const formatMoney = useMoney();
  const {repos}=useAppData();useRefreshOnFocus();const invoices=repos.invoices.list(),payments=repos.payments.list();
  return <ListScreen add={invoices.length>0&&{label:'New Invoice',onPress:()=>router.push('/invoice')}}>
    {!invoices.length?<EmptyState illustration="invoice" title="Your First Invoice" description="Bill your client and track the payment against it." actionLabel="New Invoice" onAction={()=>router.push('/invoice')} />:<ListGroup>{invoices.map((invoice,index)=>{
      const calc=calculateInvoice(invoice,payments);
      return <View key={invoice.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{invoice.code}, {formatMoney(invoice.billed_amount,invoice.currency)}</ListGroup.ItemTitle><ListGroup.ItemDescription>{repos.customers.getById(invoice.customer_id)?.client_name}, {invoice.invoice_date}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Chip variant="soft" color={calc.status==='PAID'?'success':'warning'}>{calc.status}</Chip></ListGroup.ItemSuffix></ListGroup.Item></View>
    })}</ListGroup>}
  </ListScreen>
}
