import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Label, Select, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { ScrollView, View } from 'react-native';
import { CURRENCY_INFO, CURRENCIES, type Currency, type BillingPeriod } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { useAppData } from '../lib/app-data';
import { amountMinor, selectedOption, today, useForm } from '../lib/form';

export default function ServiceScreen() {
  const {id}=useLocalSearchParams<{id?:string}>(); const {repos,db}=useAppData();const row=id?repos.services.getById(id):null;
  const decimal=(v:number|null|undefined)=>v==null?'':String(v/100);
  const form=useForm({description:row?.description??'',customer:row?.customer_id??'',project:row?.linked_project_id??'',currency:row?.currency??getHomeCurrency(db),month:row?.service_month??today().slice(0,7),period:row?.billing_period??'Monthly',reserved:row?.hours_reserved==null?'':String(row.hours_reserved),manual:row?.manual_billable_hours==null?'':String(row.manual_billable_hours),rate:decimal(row?.hourly_rate),extra:decimal(row?.excess_hourly_rate),fee:decimal(row?.fixed_fee),notes:row?.notes??''});
  const {values,change,busy,submit}=form;
  const selects=[
    {key:'customer',label:'Customer',options:repos.customers.list().map(x=>({value:x.id,label:x.client_name}))},
    {key:'project',label:'Linked Project',options:[{value:'',label:'No Linked Project'},...repos.projects.list().filter(x=>x.customer_id===values.customer).map(x=>({value:x.id,label:x.name}))]},
    {key:'currency',label:'Currency',options:CURRENCIES.map(value=>({value,label:CURRENCY_INFO[value].symbol+' '+value}))},
    {key:'period',label:'Billing Period',options:['Weekly','Monthly','One-off'].map(value=>({value,label:value}))},
  ] as const;
  const fields=[['reserved','Reserved Hours'],['manual','Manual Hours (if no time logs)'],['rate','Hourly Rate'],['extra','Extra Hourly Rate'],['fee','Fixed Fee (optional)'],['notes','Notes']] as const;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Stack.Screen options={{title:row?'Edit Service':'New Service'}}/>
    <Card><Card.Body className="gap-4">
      <TextField isRequired><Label>Description</Label><Input value={values.description} onChangeText={v=>change('description',v)}/></TextField>
      {selects.map(({key,label,options})=><View key={key} className="gap-2"><Label>{label}</Label><Select value={selectedOption(options,values[key])} onValueChange={o=>{if(o&&!Array.isArray(o)){change(key,o.value as never);if(key==='customer')change('project','');}}} presentation="dialog"><Select.Trigger><Select.Value placeholder={label}/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog"><ScrollView style={{maxHeight:320}}>{options.map(o=><Select.Item key={o.value} {...o}/>)}</ScrollView></Select.Content></Select.Portal></Select></View>)}
      <DateField label="Service Month" value={values.month} onChange={v=>change('month',v)} monthOnly/>
      {fields.map(([key,label])=>['rate','extra','fee'].includes(key)?<MoneyField key={key} label={label} currency={values.currency as Currency} value={values[key]} onChange={v=>change(key,v)}/>:<TextField key={key}><Label>{label}</Label><Input value={values[key]} onChangeText={v=>change(key,v)} keyboardType={key==='notes'?'default':'decimal-pad'}/></TextField>)}
    </Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy||!values.description.trim()||!values.customer} onPress={()=>void submit(()=>{
      if(id&&!row)throw new Error('Service not found.');
      const hours=(v:string)=>{if(!v.trim())return null;const n=Number(v);if(!Number.isFinite(n)||n<0)throw new Error('Enter valid hours.');return n;};
      const money=(v:string)=>v.trim()?amountMinor(v,true):null;
      const input={description:values.description,customer_id:values.customer,linked_project_id:values.project||null,currency:values.currency as Currency,service_month:values.month,billing_period:values.period as BillingPeriod,hours_reserved:hours(values.reserved),manual_billable_hours:hours(values.manual),hourly_rate:money(values.rate),excess_hourly_rate:money(values.extra),fixed_fee:money(values.fee),notes:values.notes||null};
      if(row)repos.services.update(row.id,input);else repos.services.create(input);router.back();
    })}>Save Service</Button>
  </FormScroll>;
}
