import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Button, ListGroup, Separator } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';

export default function CustomersScreen() {
  const { repos } = useAppData(); useRefreshOnFocus();
  const rows = repos.customers.list();
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    {(rows.length>0)&&<Button onPress={() => router.push('/customer')}>Add customer</Button>}
    {!rows.length ? <EmptyState illustration="customer" title="Your first customer" description="Keep billing and contact details together for future projects." icon="customers" tone="violet" actionLabel="Add customer" onAction={()=>router.push('/customer')} /> : <ListGroup>{rows.map((row,index) => <View key={row.id}>{index > 0 && <Separator/>}<ListGroup.Item onPress={() => router.push({pathname:'/customer',params:{id:row.id}})}>
      <ListGroup.ItemContent><ListGroup.ItemTitle>{row.client_name}</ListGroup.ItemTitle><ListGroup.ItemDescription>{row.billing_email || row.code}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
    </ListGroup.Item></View>)}</ListGroup>}
  </ScrollView>;
}
