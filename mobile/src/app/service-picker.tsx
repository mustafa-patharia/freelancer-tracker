import { showMonth } from '../lib/dates';
import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { ScrollView, View } from 'react-native';
import { useAppData,useLiveData } from '../lib/app-data';
export default function ServicePicker(){
  const {repos}=useAppData();useLiveData();const rows=repos.services.list();
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">{rows.length?<ListGroup>{rows.map((row,index)=><View key={row.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.replace({pathname:'/time-log',params:{serviceId:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{row.description}</ListGroup.ItemTitle><ListGroup.ItemDescription>{showMonth(row.service_month)}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></View>)}</ListGroup>:<EmptyState illustration="service" title="No Services to Log" description="Create a service before logging hours." actionLabel="New Service" onAction={()=>router.replace('/service')} />}</ScrollView>;
}
