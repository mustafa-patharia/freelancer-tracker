import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Label, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { invoiceItemsTotal, type Currency } from '../../../src/domain';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { currencyOptions, startCurrency } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, today, useForm } from '../lib/form';
import { Rows, ValueRow } from '../components/Rows';
export default function BillFormScreen(){
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { repos, db } = useAppData();
  const order = orderId ? repos.orders.getById(orderId) : null;
  const ordered = order ? invoiceItemsTotal(order.items) - repos.payables.listByOrder(order.id).reduce((sum, item) => sum + item.amount, 0) : 0;
  const form = useForm({ vendor: order?.supplier ?? '', description: order?.code ?? '', date: today(), due: '',
    amount: ordered > 0 ? String(ordered / 100) : '', currency: order?.currency ?? startCurrency(repos.bankAccounts.list(),getHomeCurrency(db)), kind: 'business', gst: '', gstin: '' });
  const {values,change,submit,busy}=form;
  const fields=[['vendor','Vendor'],['description','Description']] as const;
  const selects=[{key:'currency',label:'Currency',options:currencyOptions(repos.bankAccounts.list(),values.currency)},{key:'kind',label:'Expense Type',options:[{value:'business',label:'Business'},{value:'personal',label:'Personal'}]}] as const;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    {order && <Rows><ValueRow label="Purchase Order" value={order.code}/></Rows>}
    <Card><Card.Body className="gap-4">{fields.map(([key,label])=><TextField key={key}><Label>{label}</Label><Input keyboardType='default' value={values[key]} editable={!order || key !== 'vendor'} onChangeText={v=>change(key,v)}/></TextField>)}
      <MoneyField label="Amount" currency={values.currency as Currency} value={values.amount} onChange={v=>change('amount',v)} required/>
      <DateField label="Bill Date" value={values.date} onChange={v=>change('date',v)}/>
      <DateField label="Due Date" value={values.due} onChange={v=>change('due',v)} optional/>
      {values.currency==='INR'&&values.kind==='business'&&<><MoneyField label="GST Included" currency="INR" value={values.gst} onChange={v=>change('gst',v)}/>
      {!!values.gst&&<TextField><Label>Vendor GSTIN</Label><Input autoCapitalize="characters" autoCorrect={false} placeholder="Optional" value={values.gstin} onChangeText={v=>change('gstin',v)}/></TextField>}</>}
      {selects.map(({key,label,options})=><Dropdown key={key} label={label} options={options} value={values[key]} disabled={!!order} onChange={value=>change(key,value as never)}/>)}
    </Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy||!values.vendor||!values.description||!values.amount} onPress={()=>void submit(()=>{repos.payables.create({vendor:values.vendor,description:values.description,bill_date:values.date,due_date:values.due||null,currency:values.currency as Currency,amount:amountMinor(values.amount),kind:values.kind as 'business'|'personal',purchase_order_id:orderId,...(values.currency==='INR'&&values.kind==='business'&&values.gst?{gst_amount:amountMinor(values.gst,true),vendor_gstin:values.gstin}:{})});router.back();})}>Record Vendor Bill</Button>
  </FormScroll>;
}
