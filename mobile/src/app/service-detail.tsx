import { router,useLocalSearchParams } from 'expo-router';
import { Button, Card, ListGroup, Separator, Alert } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text, View } from 'react-native';
import { formatMoney } from '../../../src/domain';
import { useAppData,useRefreshOnFocus } from '../lib/app-data';
import { useForm } from '../lib/form';
export default function ServiceDetail(){
  const {id}=useLocalSearchParams<{id:string}>(),{repos}=useAppData();useRefreshOnFocus();const form=useForm({});
  const s=repos.services.getById(id);if(!s)return <Text className="text-muted font-normal p-5">Service not found.</Text>;
  const calc=repos.services.calculate(id),logs=repos.serviceTimeLogs.listByService(id),invoice=repos.invoices.list().find(i=>i.service_ids.includes(id));
  const money=(v:number|null)=>v==null?'—':formatMoney(v,s.currency);
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    <Card className="bg-violet-300 p-5"><Card.Body className="gap-2"><Text className="font-medium text-ink-500">{s.service_month}, {s.billing_period}</Text><Text className="font-display text-ink-500 text-2xl">{s.description}</Text><Text className="font-normal text-ink-500">{repos.customers.getById(s.customer_id)?.client_name}</Text><Text className="font-display text-ink-500 text-3xl">{money(calc.amount)}</Text><Text className="font-normal text-ink-500">{invoice?'Invoiced':'Amount to bill'}</Text></Card.Body><Card.Footer><Button variant="secondary" className="bg-ink-500" onPress={()=>router.push({pathname:'/service',params:{id}})}><Button.Label className="text-snow-500">Edit service</Button.Label></Button></Card.Footer></Card>
    <View className="flex-row gap-3"><Card className="flex-1 bg-violet-100"><Card.Body><Text className="font-normal text-ink-500">Reserved</Text><Text className="font-display text-ink-500 text-2xl">{s.hours_reserved??'—'} h</Text></Card.Body></Card><Card className="flex-1 bg-violet-200"><Card.Body><Text className="font-normal text-ink-500">Utilized</Text><Text className="font-display text-ink-500 text-2xl">{calc.hours_utilized??0} h</Text></Card.Body></Card></View>
    <Card><Card.Body className="gap-3">{([['Extra hours',String(calc.excess_hours??0)+' h'],['Hourly rate',money(s.hourly_rate)],['Extra rate',money(s.excess_hourly_rate)],['Fixed fee',money(s.fixed_fee)]] as const).map(([label,value])=><View key={label} className="flex-row justify-between"><Text className="text-muted font-normal">{label}</Text><Text className="text-foreground font-semibold">{value}</Text></View>)}</Card.Body></Card>
    {invoice&&<Button variant="outline" onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}>View {invoice.code}</Button>}
    <View className="flex-row justify-between items-center"><Text className="font-display text-xl text-foreground">Time logs</Text><Button size="sm" onPress={()=>router.push({pathname:'/time-log',params:{serviceId:id}})}>Log hours</Button></View>
    {logs.length?<ListGroup>{logs.map((log,index)=><View key={log.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/time-log',params:{serviceId:id,id:log.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{log.work_date}</ListGroup.ItemTitle><ListGroup.ItemDescription>{log.description??''}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-semibold text-foreground">{log.hours} h</Text></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No time logs yet.</Text>}
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {!invoice&&!logs.length&&<Button variant="danger-soft" onPress={()=>NativeAlert.alert('Delete service?','This service will be removed.',[{text:'Cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.services.softDelete(id);router.back();})}])}>Delete service</Button>}
  </ScrollView>;
}
