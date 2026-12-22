import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { ListGroup, Separator } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { useAppData,useRefreshOnFocus } from '../lib/app-data';
export default function ServicePicker(){
  const {repos}=useAppData();useRefreshOnFocus();const rows=repos.services.list();
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">{rows.length?<ListGroup>{rows.map((row,index)=><View key={row.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.replace({pathname:'/time-log',params:{serviceId:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{row.description}</ListGroup.ItemTitle><ListGroup.ItemDescription>{row.service_month}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></View>)}</ListGroup>:<EmptyState title="No services to log" description="Create a service before logging hours." icon="clock" tone="violet" actionLabel="New service" onAction={()=>router.replace('/service')} />}</ScrollView>;
}
