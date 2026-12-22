import { EmptyState } from '../../components/EmptyState';
import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Card, PressableFeedback, Tabs, SearchField, Select } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { calculateInvoice, calculateProject, formatMoney, PROJECT_STATUSES } from '../../../../src/domain';
import { useAppData,useRefreshOnFocus } from '../../lib/app-data';
import { selectedOption } from '../../lib/form';

export default function WorkScreen(){
  const {repos}=useAppData();useRefreshOnFocus();
  const [section,setSection]=useState('Projects'),[status,setStatus]=useState('All'),[customer,setCustomer]=useState(''),[query,setQuery]=useState('');
  const projects=repos.projects.list(),services=repos.services.list(),payments=repos.payments.list(),invoices=repos.invoices.list();
  const calculated=services.map(s=>({id:s.id,currency:s.currency,amount:repos.services.calculate(s.id).amount}));
  const invoiceCalcs=invoices.map(invoice=>({invoice,calculation:calculateInvoice(invoice,payments,calculated)}));
  const customers=repos.customers.list(),names=new Map(customers.map(c=>[c.id,c.client_name]));
  const customerOptions=[{value:'',label:'All customers'},...customers.map(c=>({value:c.id,label:c.client_name}))];
  const matches=(name:string,id:string)=> (!customer||customer===id)&& (name+' '+(names.get(id)??'')).toLowerCase().includes(query.trim().toLowerCase());
  const baseProjects=projects.filter(p=>matches(p.name,p.customer_id)),baseServices=services.filter(s=>matches(s.description,s.customer_id));
  const billed=(id:string)=>invoices.some(i=>i.service_ids.includes(id));
  const filters=section==='Projects'?['All',...PROJECT_STATUSES]:['All','Unbilled','Billed'];
  const projectRows=baseProjects.filter(p=>status==='All'||p.status===status);
  const serviceRows=baseServices.filter(s=>status==='All'||(status==='Billed')===billed(s.id));
  const count=(value:string)=>section==='Projects'?baseProjects.filter(p=>value==='All'||p.status===value).length:baseServices.filter(s=>value==='All'||(value==='Billed')===billed(s.id)).length;
  return <SafeAreaView edges={['top']} style={{flex:1}}>
    <ScrollView contentContainerClassName="p-5 gap-4 pb-6" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <Text className="font-display text-[34px] text-foreground">Work</Text>
      <Tabs value={section} onValueChange={v=>{setSection(v);setStatus('All');}}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>{['Projects','Services'].map(v=><Tabs.Trigger value={v} key={v} className="flex-1"><Tabs.Label>{v}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>
      <SearchField value={query} onChange={setQuery}><SearchField.Group><SearchField.SearchIcon/><SearchField.Input placeholder={section==='Projects'?'Search projects':'Search services'}/><SearchField.ClearButton/></SearchField.Group></SearchField>
      {customers.length>1&&<Select presentation="dialog" value={selectedOption(customerOptions,customer)} onValueChange={o=>{if(o&&!Array.isArray(o))setCustomer(o.value);}}><Select.Trigger><Select.Value placeholder="All customers"/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog"><Select.ListLabel>Customer</Select.ListLabel><ScrollView style={{maxHeight:300}}>{customerOptions.map(o=><Select.Item key={o.value} {...o}/>)}</ScrollView></Select.Content></Select.Portal></Select>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">{filters.map(v=><Button key={v} size="sm" variant="outline" className={v===status?'bg-ink-500 border-ink-500':undefined} onPress={()=>setStatus(v)}><Button.Label className={v===status?'text-snow-500':'text-ink-500'}>{v} {count(v)}</Button.Label></Button>)}</ScrollView>
      {section==='Projects'?<>
        {projectRows.length===0&&<EmptyState illustration={projects.length?'search':'project'} icon="project" tone="silver" title={projects.length?'No matching projects':'Your first project'} description={projects.length?'Try a different search or filter.':'Add a project to track quotations, invoices and expenses.'} actionVariant={projects.length?'outline':'primary'} actionLabel={projects.length?'Clear filters':'Add project'} onAction={()=>{if(projects.length){setStatus('All');setCustomer('');setQuery('');}else router.push('/project');}}/>}
        {projectRows.map(p=>{
          const calc=calculateProject(p,invoiceCalcs,payments),currency=p.contract_currency;
          const pipeline=calc.counts_as==='Pipeline',complete=p.status==='Completed';
          const bg=complete?'bg-silver-100':pipeline?'bg-silver-200':'bg-ink-500',fg=complete?'text-ink-500':pipeline?'text-ink-500':'text-snow-500';
          const muted=complete||pipeline?'text-ink-300':'text-silver-300';
          return <PressableFeedback key={p.id} onPress={()=>router.push({pathname:'/project-detail',params:{id:p.id}})} accessibilityRole="button" accessibilityLabel={p.name}>
            <Card className={bg+' p-5 gap-3'}><Card.Body className="gap-2">
              <Text className={'font-medium text-xs '+(complete?'text-lime-900':pipeline?'text-ink-500':'text-silver-300')}>{p.status}</Text>
              <Text className={'text-xl font-display '+fg}>{p.name}</Text>
              <Text className={'font-normal '+muted} numberOfLines={1}>{names.get(p.customer_id)}</Text>
              <View className="flex-row items-center justify-between gap-3"><Text className={'font-semibold '+fg}>{currency?formatMoney(calc.received,currency):'—'} received</Text><Text className={'font-normal text-xs '+muted}>{calc.expected!=null&&currency?formatMoney(calc.expected,currency):'Unpriced'} quoted</Text></View>
            </Card.Body></Card>
          </PressableFeedback>
        })}
      </>:<>
        {serviceRows.length===0&&<EmptyState illustration={services.length?'search':undefined} icon="clock" tone="violet" title={services.length?'No matching services':'Your first service'} description={services.length?'Try a different search or filter.':'Track recurring work and log billable hours.'} actionVariant={services.length?'outline':'primary'} actionLabel={services.length?'Clear filters':'Add service'} onAction={()=>{if(services.length){setStatus('All');setCustomer('');setQuery('');}else router.push('/service');}}/>}
        {serviceRows.map(s=>{
          const calc=repos.services.calculate(s.id);
          return <PressableFeedback key={s.id} onPress={()=>router.push({pathname:'/service-detail',params:{id:s.id}})} accessibilityRole="button" accessibilityLabel={s.description}><Card className="bg-violet-100 p-5"><Card.Body className="gap-2"><View className="flex-row justify-between"><Text className="font-medium text-xs text-ink-500">{s.service_month}</Text><Text className="font-medium text-xs text-ink-500">{billed(s.id)?'Billed':'Unbilled'}</Text></View><Text className="font-display text-ink-500 text-xl">{s.description}</Text><Text className="font-normal text-ink-500">{names.get(s.customer_id)}</Text><View className="flex-row justify-between items-center"><Text className="font-semibold text-ink-500">{calc.amount==null?'Not priced':formatMoney(calc.amount,s.currency)}</Text><Text className="font-normal text-ink-500">{calc.hours_utilized??0} h used</Text></View></Card.Body></Card></PressableFeedback>;
        })}
      </>}
    </ScrollView>
  </SafeAreaView>;
}
