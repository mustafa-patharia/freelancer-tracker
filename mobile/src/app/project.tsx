import { useCallback, useRef, useState } from 'react';
import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Button, Label, LinkButton, Select, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { ScrollView, View, Text } from 'react-native';
import { CURRENCY_INFO, CURRENCIES, PROJECT_STATUSES, formatMoney, type Currency, type ProjectStatus } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { useAppData } from '../lib/app-data';
import { amountMinor, selectedOption, today, useForm } from '../lib/form';
export default function ProjectScreen() {
  const {id}=useLocalSearchParams<{id?:string}>();const {repos,db}=useAppData();const row=id?repos.projects.getById(id):null;
  const form=useForm({name:row?.name??'',start:row?.start_date??today(),status:row?.status??'In Progress',customer:row?.customer_id??'',category:row?.category_id??'',currency:row?.contract_currency??getHomeCurrency(db),pricing:row?(row.fixed_fee!=null?'Fixed Fee':'Hourly'):'Fixed Fee',fee:row?.fixed_fee==null?'':String(row.fixed_fee/100),hours:row?.agreed_hours==null?'':String(row.agreed_hours),rate:row?.rate_per_hour==null?'':String(row.rate_per_hour/100)});
  const {values,change,busy,submit}=form;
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
    {key:'currency',label:'Contract Currency',options:CURRENCIES.map(value=>({value,label:CURRENCY_INFO[value].symbol+' '+value}))},
    {key:'pricing',label:'Pricing',options:['Fixed Fee','Hourly'].map(value=>({value,label:value}))},
  ] as const;
  let preview='—';
  try {if(values.pricing==='Fixed Fee'&&values.fee)preview=formatMoney(amountMinor(values.fee,true),values.currency as Currency);else if(values.pricing==='Hourly'&&values.hours&&values.rate&&Number(values.hours)>=0)preview=formatMoney(Math.round(Number(values.hours)*amountMinor(values.rate,true)),values.currency as Currency);}catch{}
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Stack.Screen options={{title:row?'Edit Project':'New Project'}}/>
    <Card><Card.Body className="gap-4">
      <TextField isRequired><Label>Project Name</Label><Input value={values.name} onChangeText={v=>change('name',v)}/></TextField>
      <DateField label="Start Date" value={values.start} onChange={v=>change('start',v)} optional/>
      {selects.map(({key,label,options})=><View key={key} className="gap-2"><View className="flex-row items-center justify-between"><Label>{label}</Label>{key==='customer'&&<LinkButton size="sm" hitSlop={8} onPress={addCustomer}><LinkButton.Label className="text-foreground">+ Add Customer</LinkButton.Label></LinkButton>}</View><Select isDisabled={key==='customer'&&!customers.length} value={selectedOption(options,values[key])} onValueChange={option=>{if(option&&!Array.isArray(option))change(key,option.value as never);}} presentation="dialog">
        <Select.Trigger className="w-full min-h-12"><Select.Value placeholder={key==='customer'&&!customers.length?'No customers yet':label}/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog"><Select.ListLabel>{label}</Select.ListLabel><ScrollView style={{maxHeight:320}}>{options.map(option=><Select.Item key={option.value} {...option}/>)}</ScrollView></Select.Content></Select.Portal>
      </Select></View>)}
      <TextField><Label>Agreed Hours</Label><Input keyboardType="decimal-pad" value={values.hours} onChangeText={v=>change('hours',v)}/></TextField>
      {values.pricing==='Fixed Fee'?<MoneyField label="Fixed Quoted Fee" currency={values.currency as Currency} value={values.fee} onChange={v=>change('fee',v)}/>:<MoneyField label="Rate Per Hour" currency={values.currency as Currency} value={values.rate} onChange={v=>change('rate',v)}/>}
      <Text className="font-normal text-foreground">Quoted Fee: {preview}</Text>
    </Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy||!values.name||!values.customer} onPress={()=>void submit(()=>{
      if(id&&!row)throw new Error('Project not found.');
      const hours=values.hours.trim()?Number(values.hours):null;
      if(hours!==null&&(!Number.isFinite(hours)||hours<0))throw new Error('Enter valid agreed hours.');
      if(values.start&&!/^\d{4}-\d{2}-\d{2}$/.test(values.start))throw new Error('Enter a valid start date.');
      const input={name:values.name,start_date:values.start||null,status:values.status as ProjectStatus,customer_id:values.customer,category_id:values.category||null,contract_currency:values.currency as Currency,agreed_hours:hours,fixed_fee:values.pricing==='Fixed Fee'&&values.fee?amountMinor(values.fee,true):null,rate_per_hour:values.pricing==='Hourly'&&values.rate?amountMinor(values.rate,true):null};
      if(row)repos.projects.update(row.id,input);else repos.projects.create(input);router.back();
    })}>Save Project</Button>
  </FormScroll>;
}
