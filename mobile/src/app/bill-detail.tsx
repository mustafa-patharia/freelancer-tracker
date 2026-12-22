import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Label, Select } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text, View } from 'react-native';
import { formatMoney } from '../../../src/domain';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { amountMinor, selectedOption, today, useForm } from '../lib/form';
export default function BillDetailScreen(){
  const {id}=useLocalSearchParams<{id:string}>();const {repos}=useAppData();const refresh=useRefreshOnFocus();const bill=repos.payables.getById(id);const due=bill?repos.payables.outstanding(id):0;
  const form=useForm({bank:'',date:today(),amount:due?String(due/100):''});
  if(!bill)return <View className="p-4"><Text className="font-normal text-foreground">Bill not found.</Text></View>;
  const banks=repos.bankAccounts.list().filter(bank=>bank.currency===bill.currency).map(bank=>({value:bank.id,label:bank.nickname||bank.bank_name}));
  const payments=repos.payables.listPayments().filter(payment=>payment.bill_id===id);
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
    <Card className={due>0?'bg-orange-100':'bg-lime-100'}><Card.Body className="gap-2"><Card.Title>{bill.vendor}</Card.Title><Card.Description>{bill.description} · {bill.bill_date}</Card.Description><Text className={'text-2xl font-semibold '+(due>0?'text-orange-900':'text-lime-900')}>{formatMoney(due,bill.currency)} due</Text><Text className="font-normal text-muted">Bill amount: {formatMoney(bill.amount,bill.currency)}</Text></Card.Body></Card>
    {due>0&&<Card><Card.Body className="gap-4"><Card.Title>Record payment</Card.Title><Label>Paid from</Label><Select value={selectedOption(banks,form.values.bank)} onValueChange={option=>{if(option&&!Array.isArray(option))form.change('bank',option.value);}} presentation="dialog"><Select.Trigger><Select.Value placeholder="Choose bank"/><Select.TriggerIndicator/></Select.Trigger><Select.Portal><Select.Overlay/><Select.Content presentation="dialog">{banks.map(option=><Select.Item key={option.value} {...option}/>)}</Select.Content></Select.Portal></Select>
      <DateField label="Payment date" value={form.values.date} onChange={v=>form.change('date',v)} maximumDate={new Date()}/><MoneyField label="Amount" currency={bill.currency} value={form.values.amount} onChange={v=>form.change('amount',v)} required/>
      <Button isDisabled={form.busy||!form.values.bank} onPress={()=>void form.submit(async()=>{await repos.payables.pay({bill_id:id,bank_account_id:form.values.bank,payment_date:form.values.date,amount:amountMinor(form.values.amount)});form.change('amount',String(repos.payables.outstanding(id)/100));refresh();})}>Record payment</Button>
    </Card.Body></Card>}
    {payments.map(payment=><Card key={payment.id}><Card.Body><Card.Title>{formatMoney(payment.amount,payment.currency)}</Card.Title><Card.Description>{payment.payment_date}</Card.Description></Card.Body><Card.Footer><Button variant="danger-soft" size="sm" isDisabled={form.busy} onPress={()=>NativeAlert.alert('Remove payment?','The bill and bank balance will be adjusted.',[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void form.submit(()=>{repos.payables.removePayment(payment.id);refresh();})}])}>Remove incorrect payment</Button></Card.Footer></Card>)}
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {payments.length===0&&<Button variant="danger-soft" onPress={()=>NativeAlert.alert('Remove bill?','The bill will no longer appear in payables.',[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void form.submit(async()=>{await repos.payables.removeBill(id);router.back();})}])}>Remove bill</Button>}
  </ScrollView>;
}
