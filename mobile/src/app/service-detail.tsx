import { HeaderActions } from '../components/HeaderActions';
import { router,useLocalSearchParams } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { Card, ListGroup, Alert } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';

import { useAppData,useLiveData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { useMoney } from '../lib/privacy';
import { showPopUp } from '../lib/pop-up';
export default function ServiceDetail(){
  const formatMoney = useMoney();
  const {id}=useLocalSearchParams<{id:string}>(),{repos}=useAppData();useLiveData();const form=useForm({});
  const s=repos.services.getById(id);if(!s)return <Text className="text-muted font-normal p-5">Service not found.</Text>;
  const calc=repos.services.calculate(id),logs=repos.serviceTimeLogs.listByService(id),invoice=repos.invoices.list().find(i=>i.service_ids.includes(id));
  const money=(v:number|null)=>v==null?'—':formatMoney(v,s.currency);
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <HeaderActions actions={[{icon:'edit',label:'Edit Service',onPress:()=>router.push({pathname:'/service',params:{id}})}]} more={invoice||logs.length?[]:[{label:'Delete Service',danger:true,onPress:()=>showPopUp('Delete Service?','This service will be removed.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.services.softDelete(id);router.back();})}])}]}/>
    <Card className="bg-tint-violet-strong p-5"><Card.Body className="gap-2"><Text className="font-medium text-on-violet">{s.service_month}, {s.billing_period}</Text><Text className="font-display text-on-violet text-2xl">{s.description}</Text><Text className="font-normal text-on-violet">{repos.customers.getById(s.customer_id)?.client_name}</Text><Text className="font-display text-on-violet text-3xl">{money(calc.amount)}</Text><Text className="font-normal text-on-violet">{invoice?'Invoiced':'Amount to Bill'}</Text></Card.Body></Card>
    <View className="flex-row gap-3"><Card className="flex-1 bg-tint-violet-soft"><Card.Body><Text className="font-normal text-on-violet">Reserved</Text><Text className="font-display text-on-violet text-2xl">{s.hours_reserved??'—'} h</Text></Card.Body></Card><Card className="flex-1 bg-tint-violet"><Card.Body><Text className="font-normal text-on-violet">Utilized</Text><Text className="font-display text-on-violet text-2xl">{calc.hours_utilized??0} h</Text></Card.Body></Card></View>
    <Card><Card.Body className="gap-3">{([['Extra Hours',String(calc.excess_hours??0)+' h'],['Hourly Rate',money(s.hourly_rate)],['Extra Rate',money(s.excess_hourly_rate)],['Fixed Fee',money(s.fixed_fee)]] as const).map(([label,value])=><View key={label} className="flex-row justify-between"><Text className="text-muted font-normal">{label}</Text><Text className="text-foreground font-semibold">{value}</Text></View>)}</Card.Body></Card>
    {invoice&&<Button variant="outline" onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}>View {invoice.code}</Button>}
    <View className="flex-row justify-between items-center"><Text className="font-display text-xl text-foreground">Time Logs</Text><Button size="sm" onPress={()=>router.push({pathname:'/time-log',params:{serviceId:id}})}>Log Hours</Button></View>
    {logs.length?<ListGroup>{logs.map((log,index)=><View key={log.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/time-log',params:{serviceId:id,id:log.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{log.work_date}</ListGroup.ItemTitle><ListGroup.ItemDescription>{log.description??''}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-semibold text-foreground">{log.hours} h</Text></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No time logs yet.</Text>}
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
