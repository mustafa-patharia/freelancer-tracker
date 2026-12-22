import { router,useLocalSearchParams,Stack } from 'expo-router';
import { Alert, Button, Card, Chip, ListGroup, Separator } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text, View } from 'react-native';
import { calculateInvoice, calculateProject, calculateProjectCosts, formatMoney } from '../../../src/domain';
import { useAppData,useRefreshOnFocus } from '../lib/app-data';
import { useForm } from '../lib/form';

export default function ProjectDetail(){
  const {id}=useLocalSearchParams<{id:string}>(),{repos}=useAppData();useRefreshOnFocus();const form=useForm({});
  const p=repos.projects.getById(id);
  if(!p)return <Text className="font-normal text-muted p-5">Project not found.</Text>;
  const expenses=repos.expenseItems.list().filter(e=>e.project_id===id),payments=repos.payments.list();
  const services=repos.services.list().map(s=>({id:s.id,currency:s.currency,amount:repos.services.calculate(s.id).amount}));
  const invoices=repos.invoices.list().filter(i=>i.project_id===id).map(invoice=>({invoice,calculation:calculateInvoice(invoice,payments,services)}));
  const calc=calculateProject(p,invoices,payments),cost=calculateProjectCosts(calc.expected,calc.received,expenses,invoices.map(({invoice,calculation})=>({billed:invoice.billed_amount,reimbursement:invoice.reimbursement_amount??0,applied:calculation.applied})));
  const money=(value:number|null)=>p.contract_currency&&value!=null?formatMoney(value,p.contract_currency):'—';
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    <Stack.Screen options={{title:'Project details'}}/>
    <Card className="bg-ink-500 p-5"><Card.Body className="gap-2"><Text className="font-medium text-silver-300">{p.status}</Text><Text className="font-display text-snow-500 text-2xl">{p.name}</Text><Text className="font-normal text-silver-300">{repos.customers.getById(p.customer_id)?.client_name}</Text><Text className="font-display text-snow-500 text-3xl" adjustsFontSizeToFit numberOfLines={1}>{money(calc.expected)}</Text><Text className="font-normal text-silver-300">Quoted fee</Text></Card.Body><Card.Footer><Button variant="tertiary" className="bg-ink-400" onPress={()=>router.push({pathname:'/project',params:{id}})}><Button.Label className="text-snow-500">Edit project</Button.Label></Button></Card.Footer></Card>
    <View className="flex-row gap-3"><Card className={'flex-1 '+(cost.expectedNet==null||cost.expectedNet===0?'bg-silver-100':cost.expectedNet>0?'bg-lime-200':'bg-orange-100')}><Card.Body><Text className="font-normal text-ink-500">Expected net</Text><Text className="font-display text-ink-500 text-xl" numberOfLines={1} adjustsFontSizeToFit>{money(cost.expectedNet)}</Text></Card.Body></Card><Card className={'flex-1 '+(cost.cashNet===0?'bg-silver-100':cost.cashNet>0?'bg-lime-200':'bg-orange-100')}><Card.Body><Text className="font-normal text-ink-500">Cash net</Text><Text className="font-display text-ink-500 text-xl" numberOfLines={1} adjustsFontSizeToFit>{money(cost.cashNet)}</Text></Card.Body></Card></View>
    <Card><Card.Body className="gap-3"><Card.Title>Project money</Card.Title>{([['Received',calc.received],['Included costs',cost.included],['Excluded costs',cost.extra],['Unbilled extras',cost.unbilled],['Reimbursed',cost.reimbursed],['Total billable',cost.totalBillable],['Contract balance',calc.balance]] as const).map(([label,value])=><View key={label} className="flex-row justify-between gap-2"><Text className="text-muted font-normal">{label}</Text><Text className="text-foreground font-semibold">{money(value)}</Text></View>)}</Card.Body></Card>
    <View className="flex-row gap-2"><Button className="flex-1" onPress={()=>router.push({pathname:'/expense',params:{projectId:id}})}>Add expense</Button><Button className="flex-1" variant="outline" onPress={()=>router.push({pathname:'/invoice',params:{projectId:id}})}>Create invoice</Button></View>
    <Text className="font-display text-foreground text-xl">Project expenses</Text>
    {expenses.length?<ListGroup>{expenses.map((e,index)=><View key={e.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/expense',params:{id:e.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{e.description}</ListGroup.ItemTitle><ListGroup.ItemDescription>{e.cost_treatment==='included'?'Included in quote':e.invoice_id?'Billed extra':'Unbilled extra'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-medium text-foreground">{formatMoney(e.amount,e.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No project expenses yet.</Text>}
    <Text className="font-display text-foreground text-xl">Invoices</Text>
    {invoices.length?<ListGroup>{invoices.map(({invoice,calculation},index)=><View key={invoice.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{invoice.code}</ListGroup.ItemTitle><ListGroup.ItemDescription>{formatMoney(invoice.billed_amount,invoice.currency)}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Chip variant="soft" color={calculation.status==='PAID'?'success':'warning'}>{calculation.status}</Chip></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No invoices yet.</Text>}
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {!expenses.length&&!invoices.length&&<Button variant="danger-soft" onPress={()=>NativeAlert.alert('Delete project?','This removes the project from your work list.',[{text:'Cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.projects.softDelete(id);router.back();})}])}>Delete project</Button>}
  </ScrollView>;
}
