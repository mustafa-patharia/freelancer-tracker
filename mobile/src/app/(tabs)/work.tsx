import { showMonth } from '../../lib/dates';
import { useModules } from '../../lib/modules';
import { TabPage } from '../../components/TabPage';
import { ListSearch, QUICK, SearchToggle, useListSearch } from '../../components/ListSearch';
import { EmptyState } from '../../components/EmptyState';
import { memo, useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Separator, Tabs } from 'heroui-native';
import { Section } from '../../components/Section';
import { ListGroup } from '../../components/surfaces';
import { RowAmount } from '../../components/RowEnd';
import { View } from 'react-native';
import { calculateInvoice, calculateProject, isFullyInvoiced, receivedSoFar, formatMoney, type ProjectStatus } from '../../../../src/domain';
import { useAppData } from '../../lib/app-data';
import { useBackgroundVersion } from '../../lib/live';
import { applyFilters, optionsIn, type FilterGroup } from '../../lib/filters';
import { counted } from '../../lib/form';

// The rows are memoized, so typing or filtering draws only the ones that come and go.
/** Who and what on the left, the money on the right. The heading above says the status, so no row repeats it. */
const WorkRow=memo(function WorkRow({title,detail,amount,rest,label,onPress,first}:{title:string;detail?:string;amount:string;rest:string;label:string;onPress:()=>void;first:boolean}){
  return <View>{!first&&<Separator className="mx-4"/>}<ListGroup.Item accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
    <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={2}>{title}</ListGroup.ItemTitle>{!!detail&&<ListGroup.ItemDescription numberOfLines={1}>{detail}</ListGroup.ItemDescription>}</ListGroup.ItemContent>
    <RowAmount amount={amount} note={rest||undefined}/>
  </ListGroup.Item></View>;
},(before,after)=>before.label===after.label&&before.first===after.first&&before.rest===after.rest&&before.title===after.title&&before.detail===after.detail);

/** Work in hand comes first, then work that may come, then what is over. */
const STATUS_ORDER:readonly ProjectStatus[]=['In Progress','Quotation Sent','In Discussion','Completed','Rejected'];
const BILLING=['Unbilled','Billed'] as const;

const SECTIONS=['Projects','Services'] as const;

/** `section` opens one of the lists, and `at` lets the same one be opened again. */
export default function WorkScreen(){
  const {repos}=useAppData(),version=useBackgroundVersion();
  const params=useLocalSearchParams<{section?:string;at?:string}>(),[opened,setOpened]=useState('');
  const modules=useModules(),shown=SECTIONS.filter(name=>name==='Projects'||modules.services);
  const [picked,setSection]=useState<typeof SECTIONS[number]>('Projects'),section=shown.includes(picked)?picked:'Projects';
  const search=useListSearch(section),{values}=search;
  const wanted=SECTIONS.find(name=>name===params.section);
  if(wanted&&params.at&&params.at!==opened){setOpened(params.at);setSection(wanted);search.reset();}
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
  const matches=(name:string,id:string)=>(name+' '+(names.get(id)??'')).toLowerCase().includes(search.text);
  const billed=(id:string)=>invoices.some(i=>i.service_ids.includes(id));
  const projectPaid=(id:string)=>{const calc=projectCalcs.get(id)!;return calc.expected!=null&&calc.expected>0&&calc.balance===0?'Paid':calc.received>0?'Partially Paid':'Unpaid';};
  const servicePaid=(id:string)=>invoiceCalcs.some(({invoice,calculation})=>invoice.service_ids.includes(id)&&calculation.status==='PAID')?'Paid':'Unpaid';
  const choices=(...values:readonly string[])=>values.map(value=>({value,label:value}));
  const projectGroups:FilterGroup<typeof projects[number]>[]=[
    {key:QUICK,label:'Status',options:choices(...STATUS_ORDER),test:(p,value)=>p.status===value},
    {key:'customer',label:'Customer',options:customerOptions(projects),test:(p,value)=>p.customer_id===value},
    {key:'payment',label:'Payment',options:choices('Unpaid','Partially Paid','Paid'),test:(p,value)=>projectPaid(p.id)===value},
    {key:'invoicing',label:'Invoicing',options:choices('Left to Invoice','Fully Invoiced'),test:(p,value)=>isFullyInvoiced(p,projectCalcs.get(p.id)!.expected,invoiceCalcs)===(value==='Fully Invoiced')},
    {key:'category',label:'Category',options:optionsIn(projects.map(p=>p.category_id),id=>categories.get(id)??'Other'),test:(p,value)=>p.category_id===value},
    {key:'currency',label:'Currency',options:optionsIn(projects.map(p=>p.contract_currency)),test:(p,value)=>p.contract_currency===value},
  ];
  const serviceGroups:FilterGroup<typeof services[number]>[]=[
    {key:QUICK,label:'Status',options:choices(...BILLING),test:(s,value)=>(value==='Billed')===billed(s.id)},
    {key:'customer',label:'Customer',options:customerOptions(services),test:(s,value)=>s.customer_id===value},
    {key:'payment',label:'Payment',options:choices('Unpaid','Paid'),test:(s,value)=>servicePaid(s.id)===value},
    {key:'period',label:'Billing Period',options:optionsIn(services.map(s=>s.billing_period)),test:(s,value)=>s.billing_period===value},
    {key:'currency',label:'Currency',options:optionsIn(services.map(s=>s.currency)),test:(s,value)=>s.currency===value},
  ];
  const projectRows=applyFilters(projects.filter(p=>matches(p.name,p.customer_id)),projectGroups,section==='Projects'?values:{});
  const serviceRows=applyFilters(services.filter(s=>matches(s.description,s.customer_id)),serviceGroups,section==='Services'?values:{});
  const countOf=<T,>(rows:readonly T[],groups:readonly FilterGroup<T>[])=>(value?:string)=>value?applyFilters(rows,groups,{[QUICK]:[value]}).length:rows.length;
  // With one status chosen above, its quick filter already says it.
  const oneStatus=values[QUICK]?.length===1;
  const hasRecords={Projects:projects,Services:services}[section].length>0;
  return <TabPage title="Work" list={search.key}
    actions={hasRecords ? <SearchToggle search={search} label={section}/> : undefined}
    top={<>
      {shown.length>1&&<Tabs value={section} onValueChange={v=>setSection(v as typeof section)}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>{shown.map(v=><Tabs.Trigger value={v} key={v} className="flex-1 h-11"><Tabs.Label>{v}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>}
      {hasRecords&&<ListSearch search={search} label={section}
        {...section==='Projects'?{groups:projectGroups,result:counted(projectRows.length,'Project'),count:countOf(projects,projectGroups)}:{groups:serviceGroups,result:counted(serviceRows.length,'Service'),count:countOf(services,serviceGroups)}}/>}
    </>}>
      {section==='Projects'?<>
        {projectRows.length===0&&<EmptyState illustration={projects.length?'search':'project'} title={projects.length?'No Matching Projects':'Your First Project'} description={projects.length?'Try a different search or filter.':'Add a project to track quotations, invoices and expenses.'} actionVariant={projects.length?'outline':'primary'} actionLabel={projects.length?'Clear Filters':'Add Project'} onAction={()=>{if(projects.length){search.clear();}else router.push('/project');}}/>}
        {STATUS_ORDER.map(status=>({status,rows:projectRows.filter(p=>p.status===status)})).filter(group=>group.rows.length>0).map(({status,rows})=><Section key={status} title={oneStatus?undefined:status}><ListGroup>{rows.map((p,index)=>{
          const customer=names.get(p.customer_id),{amount,rest}=receivedSoFar(projectCalcs.get(p.id)!);
          return <WorkRow key={p.id} first={index===0} title={p.name} detail={customer} amount={amount} rest={rest} label={[p.name,p.status,customer,amount+' '+rest].filter(Boolean).join(', ')} onPress={()=>router.push({pathname:'/project-detail',params:{id:p.id}})}/>;
        })}</ListGroup></Section>)}
      </>:<>
        {serviceRows.length===0&&<EmptyState illustration={services.length?'search':'service'} title={services.length?'No Matching Services':'Your First Service'} description={services.length?'Try a different search or filter.':'Track recurring work and log billable hours.'} actionVariant={services.length?'outline':'primary'} actionLabel={services.length?'Clear Filters':'Add Service'} onAction={()=>{if(services.length){search.clear();}else router.push('/service');}}/>}
        {BILLING.map(status=>({status,rows:serviceRows.filter(s=>billed(s.id)===(status==='Billed'))})).filter(group=>group.rows.length>0).map(({status,rows})=><Section key={status} title={oneStatus?undefined:status}><ListGroup>{rows.map((s,index)=>{
          const customer=names.get(s.customer_id),calc=serviceCalcs.get(s.id)!,amount=calc.amount==null?'No Rate':formatMoney(calc.amount,s.currency),month=showMonth(s.service_month);
          return <WorkRow key={s.id} first={index===0} title={s.description} detail={[customer,calc.hours_utilized?calc.hours_utilized+' h':''].filter(Boolean).join(', ')} amount={amount} rest={month} label={[s.description,status,customer,amount,month,calc.hours_utilized?calc.hours_utilized+' hours':''].filter(Boolean).join(', ')} onPress={()=>router.push({pathname:'/service-detail',params:{id:s.id}})}/>;
        })}</ListGroup></Section>)}
      </>}
  </TabPage>;
}
