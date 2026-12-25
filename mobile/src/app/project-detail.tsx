import { HeaderActions } from '../components/HeaderActions';
import { router,useLocalSearchParams } from 'expo-router';
import { Button, Chip, Separator } from 'heroui-native';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { calculateInvoice, calculateProject, calculateProjectCosts, isFullyInvoiced } from '../../../src/domain';
import { useAppData,useLiveData } from '../lib/app-data';
import { statusLabel, useForm } from '../lib/form';
import { useMoney } from '../lib/privacy';
import { showPopUp } from '../lib/pop-up';

export default function ProjectDetail(){
  const formatMoney = useMoney();
  const {id}=useLocalSearchParams<{id:string}>(),{repos}=useAppData();useLiveData();const form=useForm({});
  const p=repos.projects.getById(id);
  if(!p)return <Text className="font-normal text-muted p-5">Project not found.</Text>;
  const expenses=repos.expenseItems.list().filter(e=>e.project_id===id),payments=repos.payments.list();
  const services=repos.services.list().map(s=>({id:s.id,currency:s.currency,amount:repos.services.calculate(s.id).amount}));
  const invoices=repos.invoices.list().filter(i=>i.project_id===id).map(invoice=>({invoice,calculation:calculateInvoice(invoice,payments,services)}));
  const calc=calculateProject(p,invoices,payments),cost=calculateProjectCosts(calc.expected,calc.received,expenses,invoices.map(({invoice,calculation})=>({billed:invoice.billed_amount,reimbursement:invoice.reimbursement_amount??0,applied:calculation.applied})));
  // Nothing left to bill once the fee is invoiced, unless extra costs still wait to go on an invoice.
  const canInvoice=!isFullyInvoiced(p,calc.expected,invoices)||cost.unbilled>0;
  const money=(value:number|null)=>p.contract_currency&&value!=null?formatMoney(value,p.contract_currency):'—';
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <HeaderActions title="Project Details" actions={[{icon:'edit',label:'Edit Project',onPress:()=>router.push({pathname:'/project',params:{id}})}]} more={expenses.length||invoices.length?[]:[{label:'Delete Project',danger:true,onPress:()=>showPopUp('Delete Project?','This removes the project from your work list.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.projects.softDelete(id);router.back();})}])}]}/>
    <Card className="bg-ink-500 p-5"><Card.Body className="gap-2"><Text className="font-medium text-silver-300">{p.status}</Text><Text className="font-display text-snow-500 text-2xl">{p.name}</Text><Text className="font-normal text-silver-300">{repos.customers.getById(p.customer_id)?.client_name}</Text><Text className="font-display text-snow-500 text-3xl" adjustsFontSizeToFit numberOfLines={1}>{money(calc.expected)}</Text><Text className="font-normal text-silver-300">Quoted Fee</Text></Card.Body></Card>
    <View className="flex-row gap-3">{([['Expected Net',cost.expectedNet],['Cash Net',cost.cashNet]] as const).map(([label,net])=>{
      const [card,on]=!net?['bg-surface','text-foreground']:net>0?['bg-tint-lime','text-on-lime']:['bg-warning-soft','text-on-orange'];
      return <Card key={label} className={'flex-1 '+card}><Card.Body><Text className={'font-normal '+on}>{label}</Text><Text className={'font-display text-xl '+on} numberOfLines={1} adjustsFontSizeToFit>{money(net)}</Text></Card.Body></Card>;
    })}</View>
    <Card><Card.Body className="gap-3"><Card.Title>Project Money</Card.Title>{([['Received',calc.received],['Included Costs',cost.included],['Excluded Costs',cost.extra],['Unbilled Extras',cost.unbilled],['Reimbursed',cost.reimbursed],['Total Billable',cost.totalBillable],['Contract Balance',calc.balance]] as const).map(([label,value])=><View key={label} className="flex-row justify-between gap-2"><Text className="text-muted font-normal">{label}</Text><Text className="text-foreground font-semibold">{money(value)}</Text></View>)}</Card.Body></Card>
    <View className="flex-row items-center justify-between"><Text className="font-display text-foreground text-xl">Project Expenses</Text><Button size="sm" variant="outline" onPress={()=>router.push({pathname:'/expense',params:{projectId:id}})}>Add Expense</Button></View>
    {expenses.length?<ListGroup>{expenses.map((e,index)=><View key={e.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/expense',params:{id:e.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{e.description}</ListGroup.ItemTitle><ListGroup.ItemDescription>{e.cost_treatment==='included'?'Included in Quote':e.invoice_id?'Billed Extra':'Unbilled Extra'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-medium text-foreground">{formatMoney(e.amount,e.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No project expenses yet.</Text>}
    <View className="flex-row items-center justify-between"><Text className="font-display text-foreground text-xl">Invoices</Text>{canInvoice&&<Button size="sm" onPress={()=>router.push({pathname:'/invoice',params:{projectId:id}})}>Create Invoice</Button>}</View>
    {invoices.length?<ListGroup>{invoices.map(({invoice,calculation},index)=><View key={invoice.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{invoice.code}</ListGroup.ItemTitle><ListGroup.ItemDescription>{formatMoney(invoice.billed_amount,invoice.currency)}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix><Chip variant="soft" color={calculation.status==='PAID'?'success':'warning'}>{statusLabel(calculation.status)}</Chip></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No invoices yet.</Text>}
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
