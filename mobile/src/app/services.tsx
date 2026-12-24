import { EmptyState } from '../components/EmptyState';
import { ListScreen } from '../components/ListScreen';
import { router } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { Card, ListGroup } from '../components/surfaces';
import { Text, View } from 'react-native';

import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { useMoney } from '../lib/privacy';

export default function ServicesScreen() {
  const formatMoney = useMoney();
  const {repos}=useAppData(); useRefreshOnFocus();
  const services=repos.services.list();
  return <ListScreen add={services.length>0&&{label:'Add Service',onPress:()=>router.push('/service')}}>
    {!services.length&&<EmptyState illustration="service" title="Your First Service" description="Set up recurring or ad hoc services and track billable hours." actionLabel="Add Service" onAction={()=>router.push('/service')} />}
    {services.map(service=>{
      const logs=repos.serviceTimeLogs.listByService(service.id),calc=repos.services.calculate(service.id);
      return <Card key={service.id} className="bg-tint-violet-soft gap-3"><Card.Body className="gap-2"><Card.Title>{service.description}</Card.Title><Card.Description>{service.service_month}, {repos.customers.getById(service.customer_id)?.client_name}</Card.Description>
        <Text className="text-foreground text-xl font-semibold">{calc.amount===null?'Not priced yet':formatMoney(calc.amount,service.currency)}</Text>
        <Text className="font-normal text-muted">Reserved: {service.hours_reserved??0} h, Used: {calc.hours_utilized??0} h, Extra: {calc.excess_hours??0} h</Text>
        {logs.length>0&&<ListGroup>{logs.map((log,index)=><View key={log.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/time-log',params:{serviceId:service.id,id:log.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{log.work_date}, {log.hours} h</ListGroup.ItemTitle><ListGroup.ItemDescription>{log.description??''}</ListGroup.ItemDescription></ListGroup.ItemContent></ListGroup.Item></View>)}</ListGroup>}
      </Card.Body><Card.Footer className="gap-2 pt-3"><Button onPress={()=>router.push({pathname:'/time-log',params:{serviceId:service.id}})}>Log Hours</Button><Button variant="outline" onPress={()=>router.push({pathname:'/service',params:{id:service.id}})}>Edit Service</Button></Card.Footer></Card>
    })}
  </ListScreen>;
}
