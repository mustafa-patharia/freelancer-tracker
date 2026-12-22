import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Chip, Input, Label, TextField } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text } from 'react-native';
import * as Print from 'expo-print';
import { File } from 'expo-file-system';
import PaymentReceipt from '../components/PaymentReceipt';
import { shareFile } from '../lib/share-file';
import { calculateInvoice, formatMoney, shortPayPrompt } from '../../../src/domain';
import { invoicePdf } from '../../../src/pdf/invoice';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { useForm } from '../lib/form';
export default function InvoiceDetailScreen(){
  const {id}=useLocalSearchParams<{id:string}>();const {repos}=useAppData();const refresh=useRefreshOnFocus();const form=useForm({reason:''});
  const invoice=repos.invoices.getById(id);
  if(!invoice)return <Text className="font-normal text-foreground p-4">Invoice not found.</Text>;
  const payments=repos.payments.listByInvoice(id),active=payments.find(x=>!x.voided_at&&!x.reverses_payment_id);
  const customer=repos.customers.getById(invoice.customer_id),calc=calculateInvoice(invoice,payments),prompt=shortPayPrompt(invoice,payments);
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
    <Card><Card.Body className="gap-2"><Card.Title>{invoice.code} · {customer?.client_name}</Card.Title><Chip variant="soft" color={calc.status==='PAID'?'success':'warning'}>{calc.status}</Chip><Text className="text-foreground text-3xl font-semibold">{formatMoney(invoice.billed_amount,invoice.currency)}</Text><Text className="font-normal text-muted">Balance due: {formatMoney(calc.status==='PAID'?0:calc.receivable,calc.paid_currency)}</Text>{!!invoice.reimbursement_amount&&<Text className="font-normal text-muted">Reimbursements included: {formatMoney(invoice.reimbursement_amount,invoice.currency)}</Text>}</Card.Body></Card>
    <Button isDisabled={form.busy} onPress={()=>void form.submit(async()=>{
      if(!customer)throw new Error('Customer details not found.');
      if(!repos.settings.get('name'))throw new Error('Set your business name in Settings before generating an invoice.');
      const document=invoicePdf({invoice,customer,bank:repos.bankAccounts.getById(active?.status==='Received'?active.bank_account_id:invoice.pay_to_bank_id),payments,project:invoice.project_id?repos.projects.getById(invoice.project_id):null,services:repos.services.list().filter(x=>invoice.service_ids.includes(x.id)),reimbursements:repos.expenseItems.list().filter(x=>x.invoice_id===id),profile:repos.settings.getAll()});
      const result=await Print.printToFileAsync({html:document.html});
      await shareFile(document.fileName,'application/pdf',file=>new File(result.uri).move(file));
    })}>Share {calc.pdf_title.toLowerCase()} PDF</Button>
    {!active&&<><Button variant="outline" onPress={()=>router.push({pathname:'/payment',params:{invoiceId:id}})}>Record payment</Button><Button variant="outline" onPress={()=>router.push({pathname:'/invoice',params:{id}})}>Edit invoice</Button><Button variant="danger" onPress={()=>NativeAlert.alert('Delete invoice?','Any attached expenses will become unbilled again.',[{text:'Cancel'},{text:'Delete',style:'destructive',onPress:()=>void form.submit(async()=>{await repos.invoices.softDelete(id);router.back();})}])}>Delete invoice</Button></>}
    {payments.map(payment=><Card key={payment.id}><Card.Body className="gap-2"><Card.Title>{payment.code} · {payment.voided_at?'Voided':payment.reverses_payment_id?'Reversal':payment.status}</Card.Title><Text className="font-normal text-foreground">{formatMoney(payment.amount,payment.currency)} · {payment.date_received??'Pending'}</Text>{!payment.reverses_payment_id&&<PaymentReceipt payment={payment} onChanged={refresh}/>}{payment.id===active?.id&&payment.status==='Pending'&&<Button variant="outline" onPress={()=>router.push({pathname:'/payment',params:{invoiceId:id,id:payment.id}})}>Edit / receive payment</Button>}{payment.id===active?.id&&payment.status==='Received'&&<><TextField><Label>Reason for reversing receipt</Label><Input value={form.values.reason} onChangeText={v=>form.change('reason',v)}/></TextField><Button variant="danger" isDisabled={!form.values.reason.trim()||form.busy} onPress={()=>NativeAlert.alert('Reverse this receipt?','A matching reversal will be posted to the ledger.',[{text:'Cancel'},{text:'Reverse',style:'destructive',onPress:()=>void form.submit(async()=>{await repos.payments.void(payment.id,form.values.reason);form.change('reason','');refresh();})}])}>Reverse receipt</Button></>}</Card.Body></Card>)}
    {active?.status==='Received'&&prompt&&calc.status!=='PAID'&&<Button variant="outline" isDisabled={form.busy} onPress={()=>void form.submit(async()=>{await repos.invoices.approveShortPay(id);refresh();})}>Accept {formatMoney(prompt.shortfall,prompt.currency)} shortfall</Button>}
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
