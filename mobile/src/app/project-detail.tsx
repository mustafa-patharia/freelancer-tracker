import { HeaderActions } from '../components/HeaderActions';
import { router,useLocalSearchParams } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { LimeButton } from '../components/LimeButton';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { RowAmount } from '../components/RowEnd';
import { SummaryBadge, SummaryCard } from '../components/SummaryCard';
import { Section } from '../components/Section';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { expenseStandings } from '../../../src/data/expenseOverview';
import { showDate, showDay } from '../lib/dates';
import { useModules } from '../lib/modules';
import { confirmApproval, QUOTATION_COLORS, quotationItems, quotationLabel, wasAdded } from '../lib/quotations';
import { calculateInvoice, calculateProject, calculateProjectCosts, calculateQuotation, canQuote, deliveryDate, invoiceProjectIds, isFullyInvoiced, formatMoney, projectLineShare } from '../../../src/domain';
import { useAppData,useLiveData } from '../lib/app-data';
import { statusLabel, useForm } from '../lib/form';
import { showPopUp } from '../lib/pop-up';

export default function ProjectDetail(){
  const {id}=useLocalSearchParams<{id:string}>(),{repos}=useAppData();useLiveData();const form=useForm({}),modules=useModules();
  const p=repos.projects.getById(id);
  if(!p)return <Text className="font-normal text-muted p-4">Project not found.</Text>;
  const expenses=repos.expenseItems.list().filter(e=>e.project_id===id),payments=repos.payments.list();
  const projectOrders = repos.orders.list().filter(order => order.project_id === id);
  const serviceRows=repos.services.list(), linkedServices=serviceRows.filter(service=>service.linked_project_id===id);
  const services=serviceRows.map(s=>({id:s.id,currency:s.currency,amount:repos.services.calculate(s.id).amount}));
  const invoices=repos.invoices.list().filter(i=>invoiceProjectIds(i).includes(id)).map(invoice=>({invoice,calculation:calculateInvoice(invoice,payments,services)}));
  const calc=calculateProject(p,invoices,payments),cost=calculateProjectCosts(calc.expected,calc.received,expenses,invoices.map(({invoice,calculation})=>({
    billed:invoice.billed_amount, reimbursement:expenses.filter(item=>item.invoice_id===invoice.id).reduce((sum,item)=>sum+(item.billed_amount??item.project_amount??0),0), applied:calculation.applied,
  })),repos.moneyIn.list()),standings=expenseStandings(repos);
  // Nothing left to bill once the fee is invoiced, unless extra costs still wait to go on an invoice.
  const canInvoice=!isFullyInvoiced(p,calc.expected,invoices)||cost.unbilled>0;
  const money=(value:number|null)=>p.contract_currency&&value!=null?formatMoney(value,p.contract_currency):'—';
  const quotations=repos.quotations.listByProject(id),extra=quotations.filter(q=>q.kind==='additional'&&q.status==='Approved').reduce((sum,q)=>sum+calculateQuotation(q).total,0),delivery=deliveryDate(quotations);
  const started=p.status==='In Progress'||p.status==='Completed',originals=quotations.filter(q=>q.kind==='original'),additions=quotations.filter(q=>q.kind==='additional');
  // The project itself is what gets quoted: send its price, send another one if the customer asks, then approve it. Or start without any of that.
  const quotable=canQuote(p.status,quotations,invoices.length>0),offer=quotable?originals.find(q=>q.status==='Draft'||q.status==='Sent'):undefined;
  const quote=()=>router.push(originals[0]?{pathname:'/quotation',params:{from:(offer??originals[0]).id}}:{pathname:'/quotation',params:{projectId:id}});
  const begin=()=>void form.submit(()=>{repos.projects.update(id,{status:'In Progress'});});
  const list=(rows:typeof quotations)=><ListGroup>{rows.map((q,index)=><View key={q.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/quotation-detail',params:{id:q.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{q.kind==='original'?q.code:quotationItems(q)}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{[q.kind==='original'||wasAdded(q)?'':q.code,showDate(q.quote_date)].filter(Boolean).join(', ')}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount amount={formatMoney(calculateQuotation(q).total,q.currency)} color={QUOTATION_COLORS[quotationLabel(q)]} status={quotationLabel(q)}/></ListGroup.Item></View>)}</ListGroup>;
  const summary:[string,string][]=[...(extra?[['Original',money((calc.expected??0)-extra)],['Additional Work',money(extra)]] as [string,string][]:[]),...(delivery?[['Delivery',showDate(delivery)]] as [string,string][]:[])];
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions title="Project Details" actions={[{icon:'edit',label:'Edit Project',onPress:()=>router.push({pathname:'/project',params:{id}})}]} more={[
      ...(started&&quotable&&!offer&&modules.quotations?[{label:'Send Quotation',onPress:quote}]:[]),...(expenses.length||invoices.length||quotations.length||projectOrders.length?[]:[{label:'Delete Project',danger:true,onPress:()=>showPopUp('Delete Project','This removes the project from your work list.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.projects.softDelete(id);router.back();})}])}])]}/>
    <SummaryCard tone="ink" title={p.name} detail={repos.customers.getById(p.customer_id)?.client_name} badge={<SummaryBadge tone="ink">{p.status}</SummaryBadge>} label={extra?'Project Total':'Quoted Fee'} amount={money(calc.expected)} rows={summary}/>
    {offer?.status==='Sent'?<View className="flex-row gap-3"><Button variant="outline" className="flex-1" onPress={quote}>Revise</Button><LimeButton className="flex-1" isDisabled={form.busy} onPress={()=>confirmApproval(repos,offer,p.name,save=>void form.submit(save))}>Approve</LimeButton></View>
      :offer?<LimeButton onPress={()=>router.push({pathname:'/quotation-preview',params:{id:offer.id}})}>Send Quotation</LimeButton>
      :!started&&modules.quotations&&quotable?<LimeButton onPress={quote}>Send Quotation</LimeButton>:null}
    {!started&&offer?.status!=='Sent'&&(modules.quotations&&quotable||offer?<Button variant="outline" isDisabled={form.busy} onPress={begin}>Start Project</Button>:<LimeButton isDisabled={form.busy} onPress={begin}>Start Project</LimeButton>)}
    <View className="flex-row gap-4">{([['Expected Net',cost.expectedNet],['Cash Net',cost.cashNet]] as const).map(([label,net])=>{
      const [card,on]=!net?['bg-surface','text-foreground']:net>0?['bg-tint-lime','text-on-lime']:['bg-warning-soft','text-on-orange'];
      return <Card key={label} className={'flex-1 '+card}><Card.Body><Text className={'font-normal '+on}>{label}</Text><Text className={'font-display text-xl '+on} numberOfLines={1} adjustsFontSizeToFit>{money(net)}</Text></Card.Body></Card>;
    })}</View>
    <Card><Card.Body className="gap-3"><Card.Title>Project Money</Card.Title>{([['Received',calc.received],['Included Costs',cost.included],['Billable Costs',cost.extra],['Unbilled',cost.unbilled],['Reimbursed',cost.reimbursed],['Total Billable',cost.totalBillable],['Contract Balance',calc.balance]] as const).map(([label,value])=><View key={label} className="flex-row justify-between gap-2"><Text className="text-muted font-normal">{label}</Text><Text className="text-foreground font-semibold">{money(value)}</Text></View>)}</Card.Body></Card>
    {originals.length>0&&<Section title="Quotations">{list(originals)}</Section>}
    {(started||additions.length>0)&&<Section title="Additional Work" add={started&&{label:'Add Additional Work',onPress:()=>router.push({pathname:'/quotation',params:{projectId:id,kind:'additional'}})}}>{additions.length?list(additions):<Text className="font-normal text-muted">No additional work.</Text>}</Section>}
    {(modules.services||linkedServices.length>0)&&<Section title="Linked Services" add={modules.services&&{label:'Add Linked Service',onPress:()=>router.push({pathname:'/service',params:{projectId:id}})}}>
      {linkedServices.length>0 && <ListGroup>{linkedServices.map(service => <ListGroup.Item key={service.id} onPress={()=>router.push({pathname:'/service-detail',params:{id:service.id}})}>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{service.description}</ListGroup.ItemTitle><ListGroup.ItemDescription>{service.billing_period}</ListGroup.ItemDescription></ListGroup.ItemContent>
        <ListGroup.ItemSuffix/>
      </ListGroup.Item>)}</ListGroup>}
    </Section>}
    {(modules.expenses||expenses.length>0)&&<Section title="Expenses" add={modules.expenses&&{label:'Record Expense',onPress:()=>router.push({pathname:'/expense',params:{projectId:id}})}}>
    {expenses.length?<ListGroup>{expenses.map((e,index)=><View key={e.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/expense-detail',params:{id:e.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{e.description}</ListGroup.ItemTitle><ListGroup.ItemDescription>{[showDay(e.expense_date),e.cost_treatment==='included'?'Included':standings.get(e.id)?.status].join(', ')}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount amount={formatMoney(e.amount,e.currency)}/></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No expenses.</Text>}</Section>}
    <Section title="Invoices" add={canInvoice&&{label:'Create Invoice',onPress:()=>router.push({pathname:'/invoice',params:{projectId:id}})}}>
    {invoices.length?<ListGroup>{invoices.map(({invoice,calculation},index)=><View key={invoice.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>router.push({pathname:'/invoice-detail',params:{id:invoice.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{invoice.code}</ListGroup.ItemTitle><ListGroup.ItemDescription>{showDate(invoice.invoice_date)}</ListGroup.ItemDescription></ListGroup.ItemContent><RowAmount amount={formatMoney(invoice.project_id === id ? invoice.billed_amount : projectLineShare(invoice,id,invoice.billed_amount),invoice.currency)} color={calculation.status==='PAID'?'success':'warning'} status={statusLabel(calculation.status)}/></ListGroup.Item></View>)}</ListGroup>:<Text className="font-normal text-muted">No invoices.</Text>}</Section>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
