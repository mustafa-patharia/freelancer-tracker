import { FormScroll } from '../components/FormScroll';
import { LimeButton } from '../components/LimeButton';
import { Input } from '../components/inputs';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Checkbox, Label, Select, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { CURRENCY_INFO, CURRENCIES, formatMoney, type Currency } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { accountName, accountsFor } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, selectedOption, today, useForm } from '../lib/form';

export default function InvoiceScreen(){
  const {id,projectId}=useLocalSearchParams<{id?:string;projectId?:string}>();const {repos,db}=useAppData();
  const row=id?repos.invoices.getById(id):null,project=projectId?repos.projects.getById(projectId):null;
  const expenses=repos.expenseItems.list(), allInvoices=repos.invoices.list();
  const [serviceIds,setServiceIds]=useState<string[]>([...(row?.service_ids??[])]);
  const [expenseIds,setExpenseIds]=useState<string[]>(expenses.filter(x=>x.invoice_id===row?.id).map(x=>x.id));
  const form=useForm({date:row?.invoice_date??today(),customer:row?.customer_id??project?.customer_id??'',project:row?.project_id??project?.id??'',currency:row?.currency??project?.contract_currency??getHomeCurrency(db),bank:row?.pay_to_bank_id??'',base:row?String((row.billed_amount-(row.reimbursement_amount??0))/100):'',pct:row?.invoice_pct==null?'':String(row.invoice_pct*100),bonus:row?.bonus_received==null?'':String(row.bonus_received/100),alt:row?.alt_currency??'',altAmount:row?.alt_amount==null?'':String(row.alt_amount/100)});
  const {values,change,busy,submit}=form;
  const projects=repos.projects.list().filter(x=>x.customer_id===values.customer);
  const services=repos.services.list().filter(x=>x.customer_id===values.customer&&x.currency===values.currency&&!allInvoices.some(inv=>inv.id!==row?.id&&inv.service_ids.includes(x.id)));
  const extra=expenses.filter(x=>x.project_id===values.project&&x.cost_treatment==='excluded'&&x.project_currency===values.currency&&(!x.invoice_id||x.invoice_id===row?.id));
  const reimbursement=extra.filter(x=>expenseIds.includes(x.id)).reduce((sum,x)=>sum+(x.project_amount??0),0);
  const serviceTotal=services.filter(x=>serviceIds.includes(x.id)).reduce((sum,x)=>sum+(repos.services.calculate(x.id).amount??0),0);
  // Unchanged services keep the fee they were billed at, even if hours were logged since.
  const sameServices=!!row&&values.project===(row.project_id??'')&&serviceIds.length===row.service_ids.length&&serviceIds.every(x=>row.service_ids.includes(x));
  const billedServices=sameServices&&row.project_id?row.billed_service_amount??serviceTotal:serviceTotal;
  const banks=accountsFor(repos.bankAccounts.list(),'receive_payments',row?.pay_to_bank_id).filter(x=>x.currency===values.currency||x.currency===values.alt);
  const keys=[
    {key:'customer',label:'Customer',options:repos.customers.list().map(x=>({value:x.id,label:x.client_name}))},
    {key:'project',label:'Project (optional)',options:[{value:'',label:'No Project'},...projects.map(x=>({value:x.id,label:x.name}))]},
    {key:'currency',label:'Invoice Currency',options:CURRENCIES.map(value=>({value,label:CURRENCY_INFO[value].symbol+' '+value}))},
    {key:'alt',label:'Alternative Currency (optional)',options:[{value:'',label:'None'},...CURRENCIES.filter(v=>v!==values.currency).map(value=>({value,label:CURRENCY_INFO[value].symbol+' '+value}))]},
    {key:'bank',label:'Pay To',options:banks.map(x=>({value:x.id,label:accountName(x)+', '+x.currency}))},
  ] as const;
  let total='—';try{total=formatMoney(amountMinor(values.base||'0',true)+reimbursement,values.currency as Currency);}catch{}
  const fields=[['base','Project and Service Fee (before expenses)'],['pct','Project Milestone % (optional)'],['bonus','Bonus Received (optional)']] as const;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Stack.Screen options={{title:row?'Edit Invoice':'New Invoice'}}/>
    <Card><Card.Body className="gap-4"><DateField label="Invoice Date" value={values.date} onChange={v=>change('date',v)}/>
    {keys.map(({key,label,options})=><View key={key} className="gap-2"><Label>{label}</Label><Select value={selectedOption(options,values[key])} onValueChange={o=>{if(!o||Array.isArray(o))return;change(key,o.value as never);if(key==='customer'){change('project','');setServiceIds([]);setExpenseIds([]);}if(key==='project'){setExpenseIds([]);const p=projects.find(x=>x.id===o.value);if(p?.contract_currency){change('currency',p.contract_currency);change('bank','');change('alt','');setServiceIds([]);}}if(key==='currency'){setServiceIds([]);setExpenseIds([]);change('bank','');change('alt','');}if(key==='alt')change('bank','');}} presentation="dialog"><Select.Trigger><Select.Value placeholder={label}/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog"><ScrollView style={{maxHeight:320}}>{options.map(o=><Select.Item key={o.value} {...o}/>)}</ScrollView></Select.Content></Select.Portal></Select></View>)}
    {!!values.alt&&<MoneyField label="Alternative Invoice Total" currency={values.alt as Currency} value={values.altAmount} onChange={v=>change('altAmount',v)} required/>}
    </Card.Body></Card>
    {!!services.length&&<Card><Card.Body className="gap-3"><Card.Title>Services</Card.Title>{services.map(x=><View key={x.id} className="flex-row items-center gap-3"><Checkbox variant="secondary" accessibilityLabel={x.description} isSelected={serviceIds.includes(x.id)} onSelectedChange={v=>setServiceIds(old=>v?[...old,x.id]:old.filter(i=>i!==x.id))}/><Text className="font-normal flex-1 text-foreground">{x.description}, {formatMoney(repos.services.calculate(x.id).amount??0,x.currency)}</Text></View>)}<Text className="font-normal text-muted">Selected Services: {formatMoney(billedServices,values.currency as Currency)}</Text>{!values.project&&<Button variant="outline" onPress={()=>change('base',String(serviceTotal/100))}>Use Service Total</Button>}</Card.Body></Card>}
    {!!extra.length&&<Card><Card.Body className="gap-3"><Card.Title>Reimbursable Expenses</Card.Title>{extra.map(x=><View key={x.id} className="flex-row items-center gap-3"><Checkbox variant="secondary" accessibilityLabel={x.description} isSelected={expenseIds.includes(x.id)} onSelectedChange={v=>setExpenseIds(old=>v?[...old,x.id]:old.filter(i=>i!==x.id))}/><Text className="font-normal flex-1 text-foreground">{x.description}, {formatMoney(x.project_amount??0,values.currency as Currency)}</Text></View>)}</Card.Body></Card>}
    <Card><Card.Body className="gap-4">{fields.map(([key,label])=>key==='pct'?<TextField key={key}><Label>{label}</Label><Input value={values[key]} onChangeText={v=>change(key,v)} keyboardType="decimal-pad"/></TextField>:<MoneyField key={key} label={label} currency={values.currency as Currency} value={values[key]} onChange={v=>change(key,v)}/>)}<Text className="font-normal text-muted">Reimbursements: {formatMoney(reimbursement,values.currency as Currency)}</Text><Card.Title>Total: {total}</Card.Title></Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={busy||!values.bank||!values.customer} onPress={()=>void submit(async()=>{
      if(id&&!row)throw new Error('Invoice not found.');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(values.date))throw new Error('Enter a valid date.');
      const pct=values.pct.trim()?Number(values.pct)/100:null;if(pct!==null&&(!Number.isFinite(pct)||pct<0||pct>1))throw new Error('Enter a milestone between 0 and 100%.');
      const billed=amountMinor(values.base||'0',true)+reimbursement;
      if(!sameServices&&serviceIds.some(i=>repos.services.calculate(i).amount==null))throw new Error('Complete pricing on the selected services first.');
      if(!(sameServices&&!row.project_id)&&billed-reimbursement<billedServices)throw new Error('Invoice fee must cover the selected services.');
      const input={invoice_date:values.date,customer_id:values.customer,project_id:values.project||null,currency:values.currency as Currency,pay_to_bank_id:values.bank,billed_amount:billed,invoice_pct:pct,bonus_received:values.bonus?amountMinor(values.bonus,true):null,alt_currency:values.alt?(values.alt as Currency):null,alt_amount:values.alt?amountMinor(values.altAmount):null,service_ids:serviceIds,expense_ids:expenseIds};
      const saved=row?await repos.invoices.update(row.id,input):await repos.invoices.create(input);router.replace({pathname:'/invoice-detail',params:{id:saved.id}});
    })}>Save Invoice</LimeButton>
  </FormScroll>;
}
