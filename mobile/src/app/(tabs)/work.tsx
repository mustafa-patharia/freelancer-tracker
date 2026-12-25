import { AmountsToggle } from '../../components/AmountsToggle';
import { useTabBarSpace } from '../../components/TabBarFade';
import { SearchFilter } from '../../components/SearchFilter';
import { EmptyState } from '../../components/EmptyState';
import { memo, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Button, PressableFeedback, Tabs } from 'heroui-native';
import { Card } from '../../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ProjectRow, ServiceRow } from '../../../../src/data/types';
import { calculateInvoice, calculateProject, type calculateService, isFullyInvoiced, PROJECT_STATUSES, receivedSoFar } from '../../../../src/domain';
import { useAppData } from '../../lib/app-data';
import { useBackgroundVersion } from '../../lib/live';
import { applyFilters, optionsIn, type FilterGroup, type FilterValues } from '../../lib/filters';
import { counted } from '../../lib/form';
import { useAmountsHidden, useMoney } from '../../lib/privacy';

// The cards are memoized, so typing or filtering draws only the ones that come and go.
const ProjectCard=memo(function ProjectCard({project:p,calc,customer}:{project:ProjectRow;calc:ReturnType<typeof calculateProject>;customer?:string}){
  const amountsHidden=useAmountsHidden();
  const paid=receivedSoFar(calc,amountsHidden);
  const pipeline=calc.counts_as==='Pipeline',complete=p.status==='Completed';
  // Gunmetal is work in hand, violet is work that may come, lime is done, grey is off the table.
  const active=p.status==='In Progress';
  const bg=active?'bg-ink-500':complete?'bg-tint-lime':pipeline?'bg-tint-violet':'bg-tint-neutral-strong',fg=active?'text-snow-500':complete?'text-on-lime':pipeline?'text-on-violet':'text-foreground';
  const muted=active?'text-silver-300':'text-tint-muted';
  return <PressableFeedback onPress={()=>router.push({pathname:'/project-detail',params:{id:p.id}})} accessibilityRole="button" accessibilityLabel={[p.name,p.status,customer,paid.amount+' '+paid.rest].filter(Boolean).join(', ')}>
    <Card className={bg+' p-5 gap-3'}><Card.Body className="gap-2">
      <Text className={'font-medium text-xs '+(active?'text-silver-300':complete?'text-gain':pipeline?'text-violet-900 dark:text-violet-200':'text-tint-muted')}>{p.status}</Text>
      <Text className={'text-xl font-display '+fg}>{p.name}</Text>
      <Text className={'font-normal '+muted} numberOfLines={1}>{customer}</Text>
      <Text className={'font-normal text-sm '+muted} numberOfLines={1} adjustsFontSizeToFit><Text className={'font-semibold text-base '+fg}>{paid.amount}</Text>{paid.rest&&' '+paid.rest}</Text>
    </Card.Body></Card>
  </PressableFeedback>
});

const ServiceCard=memo(function ServiceCard({service:s,calc,billed,customer}:{service:ServiceRow;calc:ReturnType<typeof calculateService>;billed:boolean;customer?:string}){
  const formatMoney=useMoney();
  const on=billed?'text-on-violet':'text-on-orange';
  return <PressableFeedback onPress={()=>router.push({pathname:'/service-detail',params:{id:s.id}})} accessibilityRole="button" accessibilityLabel={[s.description,customer,billed?'Billed':'Unbilled',calc.amount==null?'Not priced':formatMoney(calc.amount,s.currency)].filter(Boolean).join(', ')}><Card className={(billed?'bg-tint-violet':'bg-tint-orange')+' p-5'}><Card.Body className="gap-2"><View className="flex-row justify-between"><Text className={'font-medium text-xs '+on}>{s.service_month}</Text><Text className={'font-medium text-xs '+on}>{billed?'Billed':'Unbilled'}</Text></View><Text className={'font-display text-xl '+on}>{s.description}</Text><Text className={'font-normal '+on}>{customer}</Text><View className="flex-row justify-between items-center"><Text className={'font-semibold '+on}>{calc.amount==null?'Not priced':formatMoney(calc.amount,s.currency)}</Text><Text className={'font-normal '+on}>{calc.hours_utilized??0} h used</Text></View></Card.Body></Card></PressableFeedback>;
});

export default function WorkScreen(){
  const tabBarSpace=useTabBarSpace();
  const {repos}=useAppData(),version=useBackgroundVersion();
  const [section,setSection]=useState('Projects'),[status,setStatus]=useState('All'),[query,setQuery]=useState('');
  const [chosen,setChosen]=useState<Record<string,FilterValues>>({});
  // Read again when something is saved, not on every letter typed or filter tapped.
  const {projects,services,invoices,invoiceCalcs,names,projectCalcs,serviceCalcs,categories}=useMemo(()=>{
    const projects=repos.projects.list(),services=repos.services.list(),payments=repos.payments.list(),invoices=repos.invoices.list();
    const serviceCalcs=new Map(services.map(s=>[s.id,repos.services.calculate(s.id)]));
    const calculated=services.map(s=>({id:s.id,currency:s.currency,amount:serviceCalcs.get(s.id)!.amount}));
    const invoiceCalcs=invoices.map(invoice=>({invoice,calculation:calculateInvoice(invoice,payments,calculated)}));
    return {projects,services,invoices,invoiceCalcs,serviceCalcs,version,
      names:new Map(repos.customers.list().map(c=>[c.id,c.client_name])),
      projectCalcs:new Map(projects.map(p=>[p.id,calculateProject(p,invoiceCalcs,payments)])),
      categories:new Map(repos.categories.list().map(c=>[c.id,c.name]))};
  },[repos,version]);
  const customerOptions=(rows:{customer_id:string}[])=>optionsIn(rows.map(row=>row.customer_id),id=>names.get(id)??'Customer');
  const matches=(name:string,id:string)=>(name+' '+(names.get(id)??'')).toLowerCase().includes(query.trim().toLowerCase());
  const billed=(id:string)=>invoices.some(i=>i.service_ids.includes(id));
  const projectPaid=(id:string)=>{const calc=projectCalcs.get(id)!;return calc.expected!=null&&calc.expected>0&&calc.balance===0?'Paid':calc.received>0?'Partially Paid':'Unpaid';};
  const servicePaid=(id:string)=>invoiceCalcs.some(({invoice,calculation})=>invoice.service_ids.includes(id)&&calculation.status==='PAID')?'Paid':'Unpaid';
  const choices=(...values:string[])=>values.map(value=>({value,label:value}));
  const projectGroups:FilterGroup<typeof projects[number]>[]=[
    {key:'customer',label:'Customer',options:customerOptions(projects),test:(p,value)=>p.customer_id===value},
    {key:'payment',label:'Payment',options:choices('Unpaid','Partially Paid','Paid'),test:(p,value)=>projectPaid(p.id)===value},
    {key:'invoicing',label:'Invoicing',options:choices('Left to Invoice','Fully Invoiced'),test:(p,value)=>isFullyInvoiced(p,projectCalcs.get(p.id)!.expected,invoiceCalcs)===(value==='Fully Invoiced')},
    {key:'category',label:'Category',options:optionsIn(projects.map(p=>p.category_id),id=>categories.get(id)??'Other'),test:(p,value)=>p.category_id===value},
    {key:'currency',label:'Currency',options:optionsIn(projects.map(p=>p.contract_currency)),test:(p,value)=>p.contract_currency===value},
  ];
  const serviceGroups:FilterGroup<typeof services[number]>[]=[
    {key:'customer',label:'Customer',options:customerOptions(services),test:(s,value)=>s.customer_id===value},
    {key:'payment',label:'Payment',options:choices('Unpaid','Paid'),test:(s,value)=>servicePaid(s.id)===value},
    {key:'period',label:'Billing Period',options:optionsIn(services.map(s=>s.billing_period)),test:(s,value)=>s.billing_period===value},
    {key:'currency',label:'Currency',options:optionsIn(services.map(s=>s.currency)),test:(s,value)=>s.currency===value},
  ];
  const values=chosen[section]??{};
  const baseProjects=applyFilters(projects.filter(p=>matches(p.name,p.customer_id)),projectGroups,section==='Projects'?values:{});
  const baseServices=applyFilters(services.filter(s=>matches(s.description,s.customer_id)),serviceGroups,section==='Services'?values:{});
  const setValues=(next:FilterValues)=>setChosen(all=>({...all,[section]:next}));
  const clear=()=>{setStatus('All');setValues({});setQuery('');};
  const filters=section==='Projects'?['All',...PROJECT_STATUSES]:['All','Unbilled','Billed'];
  const projectRows=baseProjects.filter(p=>status==='All'||p.status===status);
  const serviceRows=baseServices.filter(s=>status==='All'||(status==='Billed')===billed(s.id));
  const count=(value:string)=>section==='Projects'?baseProjects.filter(p=>value==='All'||p.status===value).length:baseServices.filter(s=>value==='All'||(value==='Billed')===billed(s.id)).length;
  return <SafeAreaView edges={['top']} style={{flex:1}}>
    <ScrollView contentContainerClassName="px-5 pt-5 gap-4" contentContainerStyle={{paddingBottom:tabBarSpace}} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View className="flex-row justify-between items-end"><Text accessibilityRole="header" className="font-display text-[34px] text-foreground">Work</Text><AmountsToggle className="bg-tint-neutral"/></View>
      <Tabs value={section} onValueChange={v=>{setSection(v);setStatus('All');}}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>{['Projects','Services'].map(v=><Tabs.Trigger value={v} key={v} className="flex-1 h-11"><Tabs.Label>{v}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>
      {section==='Projects'
        ?<SearchFilter query={query} onQuery={setQuery} placeholder="Search Projects" groups={projectGroups} values={values} onValues={setValues} result={counted(projectRows.length,'Project')}/>
        :<SearchFilter query={query} onQuery={setQuery} placeholder="Search Services" groups={serviceGroups} values={values} onValues={setValues} result={counted(serviceRows.length,'Service')}/>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">{filters.map(v=><Button key={v} size="sm" variant="outline" accessibilityState={{selected:v===status}} className={v===status?'bg-accent border-accent':undefined} onPress={()=>setStatus(v)}><Button.Label className={v===status?'text-accent-foreground':'text-foreground'}>{v} {count(v)}</Button.Label></Button>)}</ScrollView>
      {section==='Projects'?<>
        {projectRows.length===0&&<EmptyState illustration={projects.length?'search':'project'} title={projects.length?'No Matching Projects':'Your First Project'} description={projects.length?'Try a different search or filter.':'Add a project to track quotations, invoices and expenses.'} actionVariant={projects.length?'outline':'primary'} actionLabel={projects.length?'Clear Filters':'Add Project'} onAction={()=>{if(projects.length){clear();}else router.push('/project');}}/>}
        {projectRows.map(p=><ProjectCard key={p.id} project={p} calc={projectCalcs.get(p.id)!} customer={names.get(p.customer_id)}/>)}
      </>:<>
        {serviceRows.length===0&&<EmptyState illustration={services.length?'search':'service'} title={services.length?'No Matching Services':'Your First Service'} description={services.length?'Try a different search or filter.':'Track recurring work and log billable hours.'} actionVariant={services.length?'outline':'primary'} actionLabel={services.length?'Clear Filters':'Add Service'} onAction={()=>{if(services.length){clear();}else router.push('/service');}}/>}
        {serviceRows.map(s=><ServiceCard key={s.id} service={s} calc={serviceCalcs.get(s.id)!} billed={billed(s.id)} customer={names.get(s.customer_id)}/>)}
      </>}
    </ScrollView>
  </SafeAreaView>;
}
