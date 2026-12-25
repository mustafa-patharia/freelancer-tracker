import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router } from 'expo-router';
import { Button, Label, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { type Currency } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { currencyOptions, startCurrency } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, today, useForm } from '../lib/form';
export default function BillFormScreen(){
  const {repos,db}=useAppData();const form=useForm({vendor:'',description:'',date:today(),due:'',amount:'',currency:startCurrency(repos.bankAccounts.list(),getHomeCurrency(db)),kind:'business'});
  const {values,change,submit,busy}=form;
  const fields=[['vendor','Vendor'],['description','Description']] as const;
  const selects=[{key:'currency',label:'Currency',options:currencyOptions(repos.bankAccounts.list(),values.currency)},{key:'kind',label:'Expense Kind',options:[{value:'business',label:'Freelance'},{value:'personal',label:'Personal'}]}] as const;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Card><Card.Body className="gap-4">{fields.map(([key,label])=><TextField key={key}><Label>{label}</Label><Input keyboardType='default' value={values[key]} onChangeText={v=>change(key,v)}/></TextField>)}
      <MoneyField label="Amount" currency={values.currency as Currency} value={values.amount} onChange={v=>change('amount',v)} required/>
      <DateField label="Bill Date" value={values.date} onChange={v=>change('date',v)}/>
      <DateField label="Due Date" value={values.due} onChange={v=>change('due',v)} optional/>
      {selects.map(({key,label,options})=><Dropdown key={key} label={label} options={options} value={values[key]} onChange={value=>change(key,value as never)}/>)}
    </Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy||!values.vendor||!values.description||!values.amount} onPress={()=>void submit(()=>{repos.payables.create({vendor:values.vendor,description:values.description,bill_date:values.date,due_date:values.due||null,currency:values.currency as Currency,amount:amountMinor(values.amount),kind:values.kind as 'business'|'personal'});router.back();})}>Record Vendor Bill</Button>
  </FormScroll>;
}
