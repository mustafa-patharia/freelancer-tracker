import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Button, Card, ListGroup, Separator } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { formatMoney } from '../../../src/domain';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';

export default function ServicesScreen() {
  const {repos}=useAppData(); useRefreshOnFocus();
  const services=repos.services.list();
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    {(services.length>0)&&<Button onPress={()=>router.push('/service')}>Add service</Button>}
    {!services.length&&<EmptyState title="Your first service" description="Set up recurring or ad hoc services and track billable hours." icon="clock" tone="violet" actionLabel="Add service" onAction={()=>router.push('/service')} />}
    {services.map(service=>{
      const logs=repos.serviceTimeLogs.listByService(service.id),calc=repos.services.calculate(service.id);
      return <Card key={service.id} className="bg-violet-100 gap-3"><Card.Body className="gap-2"><Card.Title>{service.description}</Card.Title><Card.Description>{service.service_month} · {repos.customers.getById(service.customer_id)?.client_name}</Card.Description>
        <Text className="text-foreground text-xl font-semibold">{calc.amount===null?'Not priced yet':formatMoney(calc.amount,service.currency)}</Text>
        <Text className="font-normal text-muted">Reserved: {service.hours_reserved??0} h · Used: {calc.hours_utilized??0} h · Extra: {calc.excess_hours??0} h</Text>
        {logs.length>0&&<ListGroup>{logs.map((log,index)=><View key={log.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/time-log',params:{serviceId:service.id,id:log.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{log.work_date} · {log.hours} h</ListGroup.ItemTitle><ListGroup.ItemDescription>{log.description??''}</ListGroup.ItemDescription></ListGroup.ItemContent></ListGroup.Item></View>)}</ListGroup>}
      </Card.Body><Card.Footer className="gap-2 pt-3"><Button onPress={()=>router.push({pathname:'/time-log',params:{serviceId:service.id}})}>Log hours</Button><Button variant="outline" className="border-ink-500" onPress={()=>router.push({pathname:'/service',params:{id:service.id}})}>Edit service</Button></Card.Footer></Card>
    })}
  </ScrollView>;
}
