import { EmptyState } from '../components/EmptyState';
import { ListScreen } from '../components/ListScreen';
import { router } from 'expo-router';
import { Button, Chip } from 'heroui-native';
import { Card } from '../components/surfaces';
import { Text } from 'react-native';

import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { useMoney } from '../lib/privacy';
export default function BillsScreen(){
  const formatMoney = useMoney();
  const {repos}=useAppData();useRefreshOnFocus();const bills=repos.payables.list();
  return <ListScreen add={bills.length>0&&{label:'Add Vendor Bill',onPress:()=>router.push('/bill')}}>
    {!bills.length&&<EmptyState illustration="bill" title="No Vendor Bills Yet" description="Track money owed to vendors and mark bills paid when you settle them." actionLabel="Add Vendor Bill" onAction={()=>router.push('/bill')} />}
    {bills.map(bill=>{const due=repos.payables.outstanding(bill.id);return <Card key={bill.id}><Card.Body className="gap-2"><Card.Title>{bill.vendor}</Card.Title><Card.Description>{bill.description}, {bill.bill_date}</Card.Description><Text className="text-foreground font-medium">{formatMoney(bill.amount,bill.currency)}</Text><Chip variant="soft" color={due?'warning':'success'}>{due?formatMoney(due,bill.currency)+' due':'Paid'}</Chip></Card.Body><Card.Footer className="pt-3"><Button variant="outline" onPress={()=>router.push({pathname:'/bill-detail',params:{id:bill.id}})}>View Bill</Button></Card.Footer></Card>;})}
  </ListScreen>;
}
