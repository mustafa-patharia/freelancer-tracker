import { EmptyState } from '../components/EmptyState';
import { CustomerAvatar } from '../components/CustomerAvatar';
import { ListScreen } from '../components/ListScreen';
import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { View } from 'react-native';
import { useAppData, useLiveData } from '../lib/app-data';

export default function CustomersScreen() {
  const { repos } = useAppData(); useLiveData();
  const rows = repos.customers.list();
  return <ListScreen add={rows.length>0&&{label:'Add Customer',onPress:() => router.push('/customer')}}>
    {!rows.length ? <EmptyState illustration="customer" title="No Customers" description="Keep billing and contact details together for future projects." actionLabel="Add Customer" onAction={()=>router.push('/customer')} /> : <ListGroup>{rows.map((row,index) => <View key={row.id}>{index > 0 && <Separator className="ml-18 mr-4"/>}<ListGroup.Item onPress={() => router.push({pathname:'/customer',params:{id:row.id}})}>
      <ListGroup.ItemPrefix><CustomerAvatar name={row.client_name} logo={row.logo_uri} /></ListGroup.ItemPrefix>
      <ListGroup.ItemContent><ListGroup.ItemTitle>{row.client_name}</ListGroup.ItemTitle><ListGroup.ItemDescription>{row.billing_email || row.code}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
    </ListGroup.Item></View>)}</ListGroup>}
  </ListScreen>;
}
