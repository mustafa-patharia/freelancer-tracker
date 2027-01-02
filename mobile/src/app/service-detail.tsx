import { formatMoney, invoiceServiceAmount } from '../../../src/domain';
import { HeaderActions } from '../components/HeaderActions';
import { router,useLocalSearchParams } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { Card, ListGroup, Alert } from '../components/surfaces';
import { RowAmount } from '../components/RowEnd';
import { SummaryBadge, SummaryCard } from '../components/SummaryCard';
import { Section } from '../components/Section';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';

import { useAppData,useLiveData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { showPopUp } from '../lib/pop-up';
import { showDate, showMonth } from '../lib/dates';
export default function ServiceDetail(){
  const {id}=useLocalSearchParams<{id:string}>(),{repos}=useAppData();useLiveData();const form=useForm({});
  const s=repos.services.getById(id);if(!s)return <Text className="text-muted font-normal p-4">Service not found.</Text>;
  const calc=repos.services.calculate(id),logs=repos.serviceTimeLogs.listByService(id),invoice=repos.invoices.list().find(i=>i.service_ids.includes(id));
  const project=s.linked_project_id ? repos.projects.getById(s.linked_project_id) : null;
  const money=(v:number|null)=>v==null?'—':formatMoney(v,s.currency);
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions actions={[{icon:'edit',label:'Edit Service',onPress:()=>router.push({pathname:'/service',params:{id}})}]} more={invoice||logs.length?[]:[{label:'Delete Service',danger:true,onPress:()=>showPopUp('Delete Service','This service will be removed.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.services.softDelete(id);router.back();})}])}]}/>
    <SummaryCard tone="violet" title={s.description} detail={repos.customers.getById(s.customer_id)?.client_name} badge={<SummaryBadge tone="violet">{invoice?'Billed':'Unbilled'}</SummaryBadge>} label="Amount" amount={money((invoice ? invoiceServiceAmount(invoice, s.id) : null) ?? calc.amount)} rows={[[s.billing_period,showMonth(s.service_month)], ...(project ? [['Linked Project', project.name] as const] : [])]}/>
    <View className="flex-row gap-4"><Card className="flex-1 bg-tint-violet-soft"><Card.Body><Text className="font-normal text-on-violet">Reserved</Text><Text className="font-display text-on-violet text-2xl">{s.hours_reserved??'—'} h</Text></Card.Body></Card><Card className="flex-1 bg-tint-violet"><Card.Body><Text className="font-normal text-on-violet">Utilized</Text><Text className="font-display text-on-violet text-2xl">{calc.hours_utilized??0} h</Text></Card.Body></Card></View>
    <Card><Card.Body className="gap-3">{([['Extra Hours',String(calc.excess_hours??0)+' h'],['Hourly Rate',money(s.hourly_rate)],['Extra Rate',money(s.excess_hourly_rate)],['Fixed Fee',money(s.fixed_fee)]] as const).map(([label,value])=><View key={label} className="flex-row justify-between"><Text className="text-muted font-normal">{label}</Text><Text className="text-foreground font-semibold">{value}</Text></View>)}</Card.Body></Card>
    {invoice ? <Button variant="outline" onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}>View {invoice.code}</Button>
      : calc.amount != null && calc.amount > 0 && <Button variant="outline" onPress={()=>router.push({pathname:'/invoice',params:{serviceId:id}})}>Create Invoice</Button>}
    <Section title="Time Logs" add={{label:'Log Hours',onPress:()=>router.push({pathname:'/time-log',params:{serviceId:id}})}}>
    {logs.length?<ListGroup>{logs.map((log,index)=><View key={log.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/time-log',params:{serviceId:id,id:log.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{showDate(log.work_date)}</ListGroup.ItemTitle><ListGroup.ItemDescription>{log.description??''}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount amount={`${log.hours} h`}/></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No time logs yet.</Text>}</Section>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
