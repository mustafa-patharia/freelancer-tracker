import { formatMoney } from '../../../src/domain';
import { EmptyState } from '../components/EmptyState';
import { ListScreen } from '../components/ListScreen';
import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { RowAmount } from '../components/RowEnd';
import { View } from 'react-native';

import { useAppData, useLiveData } from '../lib/app-data';
import { showDate } from '../lib/dates';
export default function BillsScreen(){
  const {repos}=useAppData();useLiveData();const bills=repos.payables.list();
  return <ListScreen add={bills.length>0&&{label:'Add Vendor Bill',onPress:()=>router.push('/bill')}}>
    {!bills.length&&<EmptyState illustration="bill" title="No Vendor Bills" description="Track money owed to vendors and mark bills paid when you settle them." actionLabel="Add Vendor Bill" onAction={()=>router.push('/bill')} />}
    {bills.length>0&&<ListGroup>{bills.map((bill,index)=>{const due=repos.payables.outstanding(bill.id);return <View key={bill.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/bill-detail',params:{id:bill.id}})}>
      <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{bill.vendor}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{bill.description}, {showDate(bill.bill_date)}</ListGroup.ItemDescription></ListGroup.ItemContent>
      <RowAmount amount={formatMoney(bill.amount,bill.currency)} color={due?'warning':'success'} status={!due?'Paid':due<bill.amount?formatMoney(due,bill.currency)+' due':'Unpaid'}/>
    </ListGroup.Item></View>;})}</ListGroup>}
  </ListScreen>;
}
