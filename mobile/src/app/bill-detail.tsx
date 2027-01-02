import { formatMoney } from '../../../src/domain';
import { CoverGap, useCover } from '../components/CoverGap';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Chip } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { SummaryCard } from '../components/SummaryCard';
import { Rows, ValueRow } from '../components/Rows';
import { View } from 'react-native';
import { Text } from '../components/Text';

import { accountName, accountsFor } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { amountMinor, amountSoFar, today, useForm } from '../lib/form';
import { showPopUp } from '../lib/pop-up';
import { showDate } from '../lib/dates';
export default function BillDetailScreen(){
  const {id}=useLocalSearchParams<{id:string}>();const {repos}=useAppData();const refresh=useLiveData();const bill=repos.payables.getById(id);const due=bill?repos.payables.outstanding(id):0;
  const form=useForm({bank:'',date:today(),amount:due?String(due/100):''});
  const cover=useCover({bank:repos.bankAccounts.list().find(bank=>bank.id===form.values.bank),out:amountSoFar(form.values.amount),date:form.values.date,notes:`Covers a bill: ${bill?.vendor}`});
  if(!bill)return <View className="p-4"><Text className="font-normal text-foreground">Bill not found.</Text></View>;
  const banks=accountsFor(repos.bankAccounts.list(),'use_for_expenses').filter(bank=>bank.currency===bill.currency).map(bank=>({value:bank.id,label:accountName(bank)}));
  const payments=repos.payables.listPayments().filter(payment=>payment.bill_id===id);
  const order = bill.purchase_order_id ? repos.orders.getById(bill.purchase_order_id) : null;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions actions={[]} more={payments.length?[]:[{label:'Delete Bill',danger:true,onPress:()=>showPopUp('Delete Bill','The bill will no longer appear in payables.',[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void form.submit(async()=>{await repos.payables.removeBill(id);router.back();})}])}]}/>
    <SummaryCard title={bill.vendor} detail={`${bill.description}, ${showDate(bill.bill_date)}`} badge={<Chip variant="soft" color={due>0?'warning':'success'}>{due<=0?'Paid':due<bill.amount?'Partially Paid':'Unpaid'}</Chip>} label="Amount Due" amount={formatMoney(due,bill.currency)} rows={[['Bill Amount',formatMoney(bill.amount,bill.currency)]]}/>
    {order && <Rows><ValueRow label="Purchase Order" value={order.code} onPress={() => router.push({ pathname: '/order', params: { id: order.id } })}/></Rows>}
    {bill.currency==='INR'&&bill.kind==='business'&&<Rows><ValueRow label="GST Included" value={bill.gst_amount==null?'Not Entered':formatMoney(bill.gst_amount,'INR')} onPress={()=>router.push({pathname:'/tax-details',params:{billId:id}})}/></Rows>}
    {due>0&&<><Card><Card.Body className="gap-4"><Card.Title>Record Payment</Card.Title><Dropdown label="Payment Source" placeholder="Select" options={banks} value={form.values.bank} onChange={value=>form.change('bank',value)}/>
      <DateField label="Payment Date" value={form.values.date} onChange={v=>form.change('date',v)} past/><MoneyField label="Amount" currency={bill.currency} value={form.values.amount} onChange={v=>form.change('amount',v)} required/>
    </Card.Body></Card>
    <CoverGap cover={cover} form={form}/>
    <LimeButton isDisabled={form.busy||!form.values.bank} onPress={()=>void form.submit(async()=>{const amount=amountMinor(form.values.amount);await cover.save(inside=>inside.payables.pay({bill_id:id,bank_account_id:form.values.bank,payment_date:form.values.date,amount}),()=>{form.change('amount',String(repos.payables.outstanding(id)/100));refresh();});})}>Record Payment</LimeButton></>}
    {payments.map(payment=><Card key={payment.id}><Card.Body className="flex-row items-center justify-between gap-4"><Text className="font-normal text-muted">{showDate(payment.payment_date)}</Text><Text className="font-semibold text-foreground">{formatMoney(payment.amount,payment.currency)}</Text></Card.Body><Card.Footer className="pt-3"><Button variant="danger-soft" size="sm" isDisabled={form.busy} onPress={()=>showPopUp('Delete Payment','The bill and account balance will be adjusted.',[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void form.submit(()=>{repos.payables.removePayment(payment.id);refresh();})}])}>Remove Incorrect Payment</Button></Card.Footer></Card>)}
    {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </FormScroll>;
}
