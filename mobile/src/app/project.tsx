import { useCallback, useRef, useState } from 'react';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Button, Label, LinkButton, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { Text } from '../components/Text';
import { PROJECT_STATUSES, formatMoney, type Currency, type ProjectStatus } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { currencyOptions, startCurrency } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, today, useForm } from '../lib/form';
import { useModules } from '../lib/modules';
export default function ProjectScreen() {
  const {id}=useLocalSearchParams<{id?:string}>();const {repos,db}=useAppData(),modules=useModules();const row=id?repos.projects.getById(id):null;
  const form=useForm({name:row?.name??'',start:row?.start_date??today(),status:row?.status??(modules.quotations?'In Discussion':'In Progress'),customer:row?.customer_id??'',category:row?.category_id??'',currency:row?.contract_currency??startCurrency(repos.bankAccounts.list(),getHomeCurrency(db)),pricing:row?(row.fixed_fee!=null?'Fixed Fee':'Hourly'):'Fixed Fee',fee:row?.fixed_fee==null?'':String(row.fixed_fee/100),hours:row?.agreed_hours==null?'':String(row.agreed_hours),rate:row?.rate_per_hour==null?'':String(row.rate_per_hour/100)});
  const {values,change,busy,submit}=form;
  // The price the customer holds, sent or approved, is changed by another quotation or additional work and not here.
  const agreed=row?repos.quotations.listByProject(row.id).some(q=>q.status==='Approved'||q.status==='Sent'&&row.status==='Quotation Sent'):false;
  const [customers,setCustomers]=useState(()=>repos.customers.list());
  const beforeAdd=useRef<Set<string>|null>(null);
  useFocusEffect(useCallback(()=>{
    const fresh=repos.customers.list();
    setCustomers(fresh);
    if(beforeAdd.current){
      const added=fresh.filter(customer=>!beforeAdd.current!.has(customer.id));
      if(added.length===1)change('customer',added[0].id);
      beforeAdd.current=null;
    }
  },[repos,change]));
  const addCustomer=()=>{
    beforeAdd.current=new Set(customers.map(customer=>customer.id));
    router.push('/customer');
  };
  const selects=[
    {key:'customer',label:'Customer',options:customers.map(item=>({value:item.id,label:item.client_name}))},
    {key:'category',label:'Category (optional)',options:[{value:'',label:'No Category'},...repos.categories.list().map(item=>({value:item.id,label:item.name}))]},
    {key:'status',label:'Status',options:PROJECT_STATUSES.map(value=>({value,label:value}))},
    {key:'currency',label:'Contract Currency',options:currencyOptions(repos.bankAccounts.list(),row?.contract_currency,values.currency)},
    {key:'pricing',label:'Pricing',options:['Fixed Fee','Hourly'].map(value=>({value,label:value}))},
  ] as const;
  let preview='—';
  try {if(values.pricing==='Fixed Fee'&&values.fee)preview=formatMoney(amountMinor(values.fee,true),values.currency as Currency);else if(values.pricing==='Hourly'&&values.hours&&values.rate&&Number(values.hours)>=0)preview=formatMoney(Math.round(Number(values.hours)*amountMinor(values.rate,true)),values.currency as Currency);}catch{}
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{title:row?'Edit Project':'New Project'}}/>
    <Card><Card.Body className="gap-4">
      <TextField isRequired><Label>Project Name</Label><Input value={values.name} onChangeText={v=>change('name',v)}/></TextField>
      <DateField label="Start Date" value={values.start} onChange={v=>change('start',v)} optional/>
      {selects.filter(({key})=>!agreed||key!=='currency'&&key!=='pricing').map(({key,label,options})=><Dropdown key={key} label={label} options={options} value={values[key]} onChange={value=>change(key,value as never)}
        disabled={key==='customer'&&!customers.length} placeholder={key==='customer'&&!customers.length?'No Customers':label}
        action={key==='customer'&&<LinkButton size="sm" className="-my-3" hitSlop={8} onPress={addCustomer}><LinkButton.Label className="text-foreground">+ Add Customer</LinkButton.Label></LinkButton>}/>)}
      <TextField><Label>Agreed Hours</Label><Input keyboardType="decimal-pad" value={values.hours} onChangeText={v=>change('hours',v)}/></TextField>
      {agreed?null:values.pricing==='Fixed Fee'?<MoneyField label="Fixed Quoted Fee" currency={values.currency as Currency} value={values.fee} onChange={v=>change('fee',v)}/>:<MoneyField label="Rate Per Hour" currency={values.currency as Currency} value={values.rate} onChange={v=>change('rate',v)}/>}
      <Text className="font-normal text-foreground">Quoted Fee: {agreed?formatMoney(row!.fixed_fee??0,row!.contract_currency!):preview}</Text>
    </Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy||!values.name||!values.customer} onPress={()=>void submit(()=>{
      if(id&&!row)throw new Error('Project not found.');
      const hours=values.hours.trim()?Number(values.hours):null;
      if(hours!==null&&(!Number.isFinite(hours)||hours<0))throw new Error('Enter valid agreed hours.');
      if(values.start&&!/^\d{4}-\d{2}-\d{2}$/.test(values.start))throw new Error('Enter a valid start date.');
      const input={name:values.name,start_date:values.start||null,status:values.status as ProjectStatus,customer_id:values.customer,category_id:values.category||null,contract_currency:values.currency as Currency,agreed_hours:hours,fixed_fee:agreed?row!.fixed_fee:values.pricing==='Fixed Fee'&&values.fee?amountMinor(values.fee,true):null,rate_per_hour:agreed?row!.rate_per_hour:values.pricing==='Hourly'&&values.rate?amountMinor(values.rate,true):null};
      if(row){repos.projects.update(row.id,input);router.back();}else router.replace({pathname:'/project-detail',params:{id:repos.projects.create(input).id}});
    })}>Save Project</Button>
  </FormScroll>;
}
