import { useState } from 'react';
import MoneyField from '../components/MoneyField';
import ReceiptField from '../components/ReceiptField';
import DateField from '../components/DateField';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Input, Label, Select, TextField } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text, View } from 'react-native';
import { amountDueIn, formatMoney, payableCurrencies } from '../../../src/domain';
import { useAppData } from '../lib/app-data';
import { amountMinor, selectedOption, today, useForm } from '../lib/form';
import { pickReceipt } from '../lib/receipt';
import type { PaymentReceiptInput } from '../../../src/data/types';
export default function PaymentScreen(){
  const {invoiceId,id}=useLocalSearchParams<{invoiceId:string;id?:string}>();const {repos}=useAppData();const invoice=repos.invoices.getById(invoiceId),payment=id?repos.payments.getById(id):null;
  const initialBank=payment?.bank_account_id??invoice?.pay_to_bank_id??'',bank=repos.bankAccounts.getById(initialBank);
  const due=bank&&invoice?amountDueIn(invoice,bank.currency):invoice?.billed_amount;
  const form=useForm({bank:initialBank,date:payment?.date_received??today(),payer:payment?.payer??(invoice?repos.customers.getById(invoice.customer_id)?.default_payer??'':''),amount:payment?String(payment.amount/100):due==null?'':String(due/100),status:payment?.status??'Received'});
  // undefined: unchanged; null: remove the saved one when the payment is saved.
  const [receipt,setReceipt]=useState<PaymentReceiptInput|null>();
  const [saved]=useState(()=>{const row=payment?repos.paymentReceipts.getByPayment(payment.id):null;return row&&{...row,data:row.mime_type.startsWith('image/')?repos.paymentReceipts.data(row.id):null};});
  const shown=receipt===undefined?saved:receipt;
  if(!invoice)return <Text className="font-normal text-foreground p-4">Invoice not found.</Text>;
  const banks=repos.bankAccounts.list().filter(x=>payableCurrencies(invoice).includes(x.currency)),options=banks.map(x=>({value:x.id,label:(x.nickname||x.bank_name)+' · '+x.currency}));
  const selected=banks.find(x=>x.id===form.values.bank),expected=selected?amountDueIn(invoice,selected.currency):null;
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
    <Card><Card.Body className="gap-4"><Card.Title>{invoice.code}</Card.Title>
    <View className="gap-2"><Label>Receiving account</Label><Select value={selectedOption(options,form.values.bank)} onValueChange={o=>{if(o&&!Array.isArray(o)){form.change('bank',o.value);const b=banks.find(x=>x.id===o.value);const a=b?amountDueIn(invoice,b.currency):null;if(a!=null)form.change('amount',String(a/100));}}} presentation="dialog"><Select.Trigger><Select.Value placeholder="Select bank"/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog">{options.map(o=><Select.Item key={o.value} {...o}/>)}</Select.Content></Select.Portal></Select></View>
    {expected!==null&&selected&&<Text className="font-normal text-muted">Expected: {formatMoney(expected,selected.currency)}</Text>}
    {form.values.status==='Received'&&<DateField label="Received date" value={form.values.date} onChange={v=>form.change('date',v)} maximumDate={new Date()}/>}
    <MoneyField label={form.values.status==='Pending'?'Expected amount':'Amount received'} currency={selected?.currency} value={form.values.amount} onChange={v=>form.change('amount',v)} required/>
    <TextField><Label>Payer</Label><Input value={form.values.payer} onChangeText={v=>form.change('payer',v)}/></TextField>
    <View className="gap-2"><Label>Status</Label><Select value={{value:form.values.status,label:form.values.status}} onValueChange={o=>{if(o&&!Array.isArray(o))form.change('status',o.value as 'Received'|'Pending');}} presentation="dialog"><Select.Trigger><Select.Value placeholder="Status"/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog">{['Received','Pending'].map(value=><Select.Item key={value} value={value} label={value}/>)}</Select.Content></Select.Portal></Select></View>
    <ReceiptField receipt={shown} data={shown?.data??null} busy={form.busy} onChoose={()=>void form.submit(async()=>{const next=await pickReceipt();if(next)setReceipt(next);})} onRemove={()=>setReceipt(null)}/>
    </Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={form.busy||!selected||payment?.status==='Received'} onPress={()=>void form.submit(async()=>{const v=form.values;if(v.status==='Received'&&!/^\d{4}-\d{2}-\d{2}$/.test(v.date))throw new Error('Enter a valid receipt date.');if(id&&!payment)throw new Error('Payment not found.');const input={bank_account_id:v.bank,date_received:v.status==='Received'?v.date:null,amount:amountMinor(v.amount),payer:v.payer||null,status:v.status,receipt};if(payment)await repos.payments.update(payment.id,input);else await repos.payments.create({...input,invoice_id:invoice.id});router.back();})}>Save payment</Button>
    {payment?.status==='Pending'&&<Button variant="danger" onPress={()=>NativeAlert.alert('Delete pending payment?','No cash was recorded.',[{text:'Cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(()=>{repos.payments.softDelete(payment.id);router.back();})}])}>Delete pending payment</Button>}
  </ScrollView>;
}
