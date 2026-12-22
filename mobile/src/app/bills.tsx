import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Button, Card, Chip } from 'heroui-native';
import { ScrollView, Text } from 'react-native';
import { formatMoney } from '../../../src/domain';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
export default function BillsScreen(){
  const {repos}=useAppData();useRefreshOnFocus();const bills=repos.payables.list();
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">{(bills.length>0)&&<Button onPress={()=>router.push('/bill')}>Add vendor bill</Button>}
    {!bills.length&&<EmptyState title="No vendor bills yet" description="Track money owed to vendors and mark bills paid when you settle them." icon="invoice" tone="orange" actionLabel="Add vendor bill" onAction={()=>router.push('/bill')} />}
    {bills.map(bill=>{const due=repos.payables.outstanding(bill.id);return <Card key={bill.id}><Card.Body className="gap-2"><Card.Title>{bill.vendor}</Card.Title><Card.Description>{bill.description} · {bill.bill_date}</Card.Description><Text className="text-foreground font-medium">{formatMoney(bill.amount,bill.currency)}</Text><Chip variant="soft" color={due?'warning':'success'}>{due?formatMoney(due,bill.currency)+' due':'Paid'}</Chip></Card.Body><Card.Footer><Button variant="outline" onPress={()=>router.push({pathname:'/bill-detail',params:{id:bill.id}})}>View bill</Button></Card.Footer></Card>;})}
  </ScrollView>;
}
